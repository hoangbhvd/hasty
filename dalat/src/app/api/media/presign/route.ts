import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/session";
import { getManagedFacility, getManagedProperty } from "@/lib/access";
import { getBookingForParty } from "@/lib/booking-finance";
import { ALLOWED_TYPES, IMAGE_EXT, avatarKey, bcTemplateKey, billPrefix, coverKey, voucherCoverKey, logoKey, keyPrefix, presignFixed, presignUpload, r2Configured } from "@/lib/r2";

const body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("media").default("media"), propertyId: z.uuid(), contentType: z.string(), size: z.number().int().positive() }),
  z.object({ kind: z.literal("avatar"), contentType: z.string(), size: z.number().int().positive() }),
  z.object({ kind: z.literal("bcpdf"), facilityId: z.uuid(), contentType: z.string(), size: z.number().int().positive() }),
  z.object({ kind: z.literal("logo"), facilityId: z.uuid(), contentType: z.string(), size: z.number().int().positive() }),
  z.object({ kind: z.literal("vcover"), facilityId: z.uuid(), contentType: z.string(), size: z.number().int().positive() }),
  z.object({ kind: z.literal("cover"), propertyId: z.uuid(), contentType: z.string(), size: z.number().int().positive() }),
  z.object({ kind: z.literal("bill"), bookingId: z.uuid(), contentType: z.string(), size: z.number().int().positive() }),
]);

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  if (!r2Configured()) return NextResponse.json({ error: "Chưa cấu hình Cloudflare R2" }, { status: 503 });

  const raw = await req.json().catch(() => null);
  const parsed = body.safeParse(raw && typeof raw === "object" && !("kind" in raw) ? { ...raw, kind: "media" } : raw);
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  const p = parsed.data;

  if (p.kind === "bcpdf") {
    if (p.contentType !== "application/pdf") return NextResponse.json({ error: "Chỉ nhận file PDF" }, { status: 400 });
    if (p.size > 10 * 1024 * 1024) return NextResponse.json({ error: "PDF quá lớn (tối đa 10MB)" }, { status: 400 });
    if (!(await getManagedFacility(user.id, p.facilityId))) return NextResponse.json({ error: "Không có quyền" }, { status: 403 });
    return NextResponse.json(await presignFixed(bcTemplateKey(p.facilityId), p.contentType));
  }
  if (p.kind === "avatar" || p.kind === "cover" || p.kind === "vcover" || p.kind === "logo") {
    const ext = IMAGE_EXT[p.contentType];
    if (!ext) return NextResponse.json({ error: "Ảnh đại diện phải là WebP hoặc JPG" }, { status: 400 });
    if (p.size > 2 * 1024 * 1024) return NextResponse.json({ error: "Ảnh quá lớn (tối đa 2MB sau khi nén)" }, { status: 400 });
    if (p.kind === "avatar") return NextResponse.json(await presignFixed(avatarKey(user.id, ext), p.contentType));
    if (p.kind === "cover") {
      if (!(await getManagedProperty(user.id, p.propertyId))) return NextResponse.json({ error: "Không có quyền" }, { status: 403 });
      return NextResponse.json(await presignFixed(coverKey(p.propertyId, ext), p.contentType));
    }
    if (!(await getManagedFacility(user.id, p.facilityId))) return NextResponse.json({ error: "Không có quyền" }, { status: 403 });
    return NextResponse.json(await presignFixed((p.kind === "logo" ? logoKey : voucherCoverKey)(p.facilityId, ext), p.contentType));
  }

  const type = ALLOWED_TYPES[p.contentType];
  if (!type) return NextResponse.json({ error: "Chỉ hỗ trợ JPG, PNG, WebP, MP4, MOV" }, { status: 400 });
  if (p.kind === "bill" && type.media !== "IMAGE") return NextResponse.json({ error: "Ảnh bill phải là JPG, PNG hoặc WebP" }, { status: 400 });
  if (p.size > type.maxBytes) return NextResponse.json({ error: `File quá lớn (tối đa ${type.maxBytes / 1024 / 1024}MB)` }, { status: 400 });

  if (p.kind === "bill") {
    if (!(await getBookingForParty(user.id, p.bookingId))) return NextResponse.json({ error: "Không có quyền" }, { status: 403 });
    return NextResponse.json(await presignUpload(billPrefix(p.bookingId), p.contentType));
  }
  if (!(await getManagedProperty(user.id, p.propertyId))) return NextResponse.json({ error: "Không có quyền" }, { status: 403 });
  return NextResponse.json(await presignUpload(keyPrefix(p.propertyId), p.contentType));
}
