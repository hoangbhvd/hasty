import { z } from "zod";
import { getCurrentUser } from "@/lib/session";
import { getManagedFacility } from "@/lib/access";
import { parseVoucherConfig } from "@/lib/voucher-config";
import { PdfmeError, fetchBasePdf } from "@/lib/voucher-pdfme";

/** PDF nền của cơ sở, cho trình thiết kế kéo thả (cùng origin nên không cần CORS cho bucket). Chỉ người quản lý cơ sở. */
export async function GET(_: Request, ctx: { params: Promise<{ facilityId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const { facilityId } = await ctx.params;
  if (!z.uuid().safeParse(facilityId).success) return Response.json({ error: "Không hợp lệ" }, { status: 400 });
  const p = await getManagedFacility(user.id, facilityId);
  if (!p) return Response.json({ error: "Không có quyền" }, { status: 403 });
  const url = parseVoucherConfig(p.voucherConfig).pdfme_config.base_pdf_url;
  if (!url) return Response.json({ error: "Chưa có PDF nền" }, { status: 404 });
  try {
    return new Response(new Uint8Array(await fetchBasePdf(url)), { headers: { "Content-Type": "application/pdf", "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof PdfmeError) return Response.json({ error: e.message }, { status: 502 });
    throw e;
  }
}
