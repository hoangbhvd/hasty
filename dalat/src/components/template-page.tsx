import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getManagedFacility } from "@/lib/access";
import { r2Configured } from "@/lib/r2";
import { parseVoucherConfig } from "@/lib/voucher-config";
import { VoucherStudio } from "@/components/voucher-studio";

/** Trang chỉnh mẫu phiếu xác nhận của một cơ sở (chủ nhà, hoặc CTV với homestay ngoài). */
export async function TemplatePage({ userId, facilityId, backHref }: { userId: string; facilityId: string; backHref: string }) {
  if (!/^[0-9a-f-]{36}$/.test(facilityId)) notFound();
  const f = await getManagedFacility(userId, facilityId);
  if (!f) notFound();
  const [media, recent] = await Promise.all([
    prisma.propertyMedia.findMany({ where: { property: { facilityId }, mediaType: "IMAGE" }, orderBy: [{ property: { name: "asc" } }, { sortOrder: "asc" }], select: { url: true } }),
    prisma.booking.findMany({ where: { property: { facilityId } }, orderBy: { createdAt: "desc" }, take: 24, select: { voucherToken: true, groupVoucherToken: true, bookingCode: true, guestName: true } }),
  ]);
  // đơn nhiều căn chỉ hiện một lần, xem bằng phiếu chung
  const previews = [...new Map(recent.map((x) => [x.groupVoucherToken ?? x.voucherToken, `${x.bookingCode} · ${x.guestName}`]))].slice(0, 8).map(([token, label]) => ({ token, label }));
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <Link href={backHref} className="text-sm text-muted-foreground">← Quay lại</Link>
        <h1 className="text-2xl font-semibold">Mẫu phiếu xác nhận · {f.name}</h1>
        <p className="text-sm text-muted-foreground">Dùng chung cho mọi căn trong cơ sở. Phiếu gửi khách (xuất PNG / PDF A4), không bao giờ hiển thị giá Net.</p>
      </div>
      <VoucherStudio
        facilityId={facilityId} config={parseVoucherConfig(f.voucherConfig)} images={media.map((m) => ({ url: m.url }))}
        propertyName={f.name} address={f.address} r2Ready={r2Configured()} previews={previews}
      />
    </div>
  );
}
