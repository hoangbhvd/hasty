"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getManagedFacility } from "@/lib/access";
import { AVAILABLE_TEMPLATES, parsePdfme, parseVoucherConfig, type PdfmeVar, type VoucherConfig } from "@/lib/voucher-config";
import { detectPdfVars } from "@/lib/pdf-vars";
import { fetchBasePdf } from "@/lib/voucher-pdfme";
import { configFromForm } from "@/lib/voucher-form";
import { bcTemplateKey, facilityPrefix, keyFromUrl, publicUrlFor, r2Configured } from "@/lib/r2";
import { regenerateVoucherToken, setRentalLabel, setVoucherExpiry, VoucherLinkError } from "@/lib/voucher-link";
import type { FormState } from "@/app/(auth)/actions";

const HEX = /^#[0-9a-fA-F]{6}$/;
const UUID = /^[0-9a-f-]{36}$/i;

const refresh = () => revalidatePath("/", "layout");

/** Mẫu phiếu thuộc cơ sở: mọi căn trong cơ sở dùng chung. */
export async function saveVoucherConfigAction(facilityId: string, _: FormState, fd: FormData): Promise<FormState> {
  const cur = await ownedConfig(facilityId);
  if (!cur) return { error: "Không có quyền" };
  const prev = cur.config;

  const s = (k: string) => String(fd.get(k) ?? "");
  for (const k of ["primary_color", "background_color"]) if (!HEX.test(s(k))) return { error: "Màu phải có dạng #RRGGBB" };
  if (!(AVAILABLE_TEMPLATES as readonly string[]).includes(s("template_id"))) return { error: "Mẫu này chưa khả dụng" };

  const uploaded = (url: string, name: string) => !!keyFromUrl(url.split("?")[0])?.startsWith(`${facilityPrefix(facilityId)}${name}.`);
  // Ảnh bìa: giữ ảnh đang dùng, ảnh tải thẳng cho phiếu, hoặc ảnh của một căn trong cơ sở (không nhận URL tuỳ ý)
  const cover: string | null = s("cover_image_url") || null;
  if (cover && cover !== prev.branding.cover_image_url && !uploaded(cover, "voucher-cover")) {
    const m = await prisma.propertyMedia.findFirst({ where: { property: { facilityId }, url: cover, mediaType: "IMAGE" }, select: { url: true } });
    if (!m) return { error: "Ảnh bìa không thuộc cơ sở này" };
  }

  // Logo chỉ nhận ảnh đang dùng hoặc file đã tải lên cho chính cơ sở này
  const logo: string | null = s("logo_url") || null;
  if (logo && logo !== prev.branding.logo_url && !uploaded(logo, "logo")) return { error: "Logo không hợp lệ" };
  // mode + pdfme_config do tab "Canva + kéo thả" quản lý, form này không đụng tới
  const config = configFromForm(fd, { cover, logo, mode: prev.mode, pdfme: prev.pdfme_config });
  await prisma.facility.update({ where: { id: facilityId }, data: { voucherConfig: config } });
  refresh();
  return {};
}

async function linkRun(f: () => Promise<unknown>, bookingId: string): Promise<FormState> {
  try {
    await f();
  } catch (e) {
    if (e instanceof VoucherLinkError) return { error: e.message };
    console.error(e);
    return { error: "Không thực hiện được, thử lại" };
  }
  revalidatePath(`/host/bookings/${bookingId}`);
  revalidatePath(`/broker/bookings/${bookingId}`);
  return {};
}

export async function regenerateVoucherLinkAction(bookingId: string): Promise<FormState> {
  const user = await requireUser();
  return linkRun(() => regenerateVoucherToken(user.id, bookingId), bookingId);
}

export async function setRentalLabelAction(bookingId: string, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  return linkRun(() => setRentalLabel(user.id, bookingId, String(fd.get("rentalLabel") ?? "")), bookingId);
}

/** days: 0 = bỏ hạn */
export async function setVoucherExpiryAction(bookingId: string, days: number): Promise<FormState> {
  const user = await requireUser();
  return linkRun(() => setVoucherExpiry(user.id, bookingId, days === 0 ? null : days), bookingId);
}

async function ownedConfig(facilityId: string) {
  const user = await requireUser();
  const facility = UUID.test(facilityId) ? await getManagedFacility(user.id, facilityId) : null;
  if (!facility) return null;
  return { config: parseVoucherConfig(facility.voucherConfig) };
}

async function savePdfme(facilityId: string, patch: (c: VoucherConfig) => VoucherConfig) {
  const cur = await ownedConfig(facilityId);
  if (!cur) return { error: "Không có quyền" };
  await prisma.facility.update({ where: { id: facilityId }, data: { voucherConfig: patch(cur.config) } });
  refresh();
  return {};
}

/** Ghi nhận PDF nền đã tải lên R2 (khoá cố định, ?v= để làm mới cache). */
export async function registerPdfmeBaseAction(facilityId: string): Promise<{ error?: string }> {
  if (!r2Configured()) return { error: "Chưa cấu hình Cloudflare R2" };
  return savePdfme(facilityId, (c) => ({ ...c, pdfme_config: { ...c.pdfme_config, base_pdf_url: `${publicUrlFor(bcTemplateKey(facilityId))}?v=${Date.now()}` } }));
}

export async function setVoucherModeAction(facilityId: string, mode: string): Promise<{ error?: string }> {
  const cur = await ownedConfig(facilityId);
  if (!cur) return { error: "Không có quyền" };
  if (mode !== "TEMPLATE" && mode !== "CUSTOM_PDFME") return { error: "Chế độ không hợp lệ" };
  if (mode === "CUSTOM_PDFME" && (!cur.config.pdfme_config.base_pdf_url || cur.config.pdfme_config.schemas.length === 0)) {
    return { error: "Hãy tải PDF nền và đặt ít nhất 1 ô biến động rồi lưu mẫu trước" };
  }
  return savePdfme(facilityId, (c) => ({ ...c, mode }));
}

/** Quét PDF nền tìm biến {{...}}; giữ lại lựa chọn dữ liệu đã gán cho các biến cùng tên. */
export async function detectPdfmeVarsAction(facilityId: string): Promise<{ error?: string; vars?: PdfmeVar[] }> {
  const cur = await ownedConfig(facilityId);
  if (!cur) return { error: "Không có quyền" };
  const url = cur.config.pdfme_config.base_pdf_url;
  if (!url) return { error: "Chưa có PDF nền" };
  let found;
  try {
    found = await detectPdfVars(await fetchBasePdf(url));
  } catch (e) {
    console.error(e);
    return { error: "Không đọc được PDF nền để tìm biến" };
  }
  const old = new Map(cur.config.pdfme_config.vars.map((v) => [v.tag, v.field]));
  const vars: PdfmeVar[] = found.map((v) => ({ ...v, field: old.get(v.tag) ?? null }));
  const r = await savePdfme(facilityId, (c) => ({ ...c, pdfme_config: parsePdfme({ ...c.pdfme_config, vars }) }));
  return r.error ? r : { vars: parsePdfme({ vars }).vars };
}

/** Lưu ô biến động + dữ liệu gán cho từng biến {{...}}. Vị trí/màu che của biến lấy từ lần quét, client chỉ được đổi `field`. */
export async function savePdfmeAction(facilityId: string, schemas: unknown, mapping: unknown): Promise<{ error?: string }> {
  const m = mapping && typeof mapping === "object" ? (mapping as Record<string, unknown>) : {};
  return savePdfme(facilityId, (c) => ({
    ...c,
    pdfme_config: parsePdfme({
      base_pdf_url: c.pdfme_config.base_pdf_url, schemas,
      vars: c.pdfme_config.vars.map((v) => ({ ...v, field: typeof m[v.tag] === "string" && m[v.tag] ? m[v.tag] : null })),
    }),
  }));
}
