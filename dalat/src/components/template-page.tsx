import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getManagedProperty } from "@/lib/access";
import { r2Configured } from "@/lib/r2";
import { parseVoucherConfig } from "@/lib/voucher-config";
import { VoucherStudio } from "@/components/voucher-studio";

/** Trang riêng chỉnh mẫu phiếu xác nhận của một căn (chủ nhà, hoặc CTV với homestay ngoài). */
export async function TemplatePage({ userId, propertyId, backHref }: { userId: string; propertyId: string; backHref: string }) {
  if (!/^[0-9a-f-]{36}$/.test(propertyId)) notFound();
  const p = await getManagedProperty(userId, propertyId);
  if (!p) notFound();
  const [media, recent] = await Promise.all([
    prisma.propertyMedia.findMany({ where: { propertyId, mediaType: "IMAGE" }, orderBy: { sortOrder: "asc" }, select: { url: true } }),
    prisma.booking.findMany({ where: { propertyId }, orderBy: { createdAt: "desc" }, take: 8, select: { voucherToken: true, bookingCode: true, guestName: true } }),
  ]);
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <Link href={backHref} className="text-sm text-muted-foreground">← {p.name}</Link>
        <h1 className="text-2xl font-semibold">Mẫu phiếu xác nhận</h1>
        <p className="text-sm text-muted-foreground">Phiếu gửi khách (xuất PNG / PDF A4), không bao giờ hiển thị giá Net.</p>
      </div>
      <VoucherStudio
        propertyId={propertyId} config={parseVoucherConfig(p.voucherConfig)} images={media.map((m) => ({ url: m.url }))}
        propertyName={p.name} address={p.address} r2Ready={r2Configured()}
        previews={recent.map((x) => ({ token: x.voucherToken, label: `${x.bookingCode} · ${x.guestName}` }))}
      />
    </div>
  );
}
