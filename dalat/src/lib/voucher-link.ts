import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { getBookingForParty } from "@/lib/booking-finance";

export class VoucherLinkError extends Error {}

async function owned(userId: string, bookingId: string) {
  const l = await getBookingForParty(userId, bookingId);
  if (!l) throw new VoucherLinkError("Không có quyền");
  const b = l.booking;
  // Người tạo đơn ghép quản lý phiếu chung → thao tác áp dụng cho mọi booking trong đơn
  const group = b.groupId && (b.brokerId ?? b.hostId) === userId ? b.groupId : null;
  return { id: b.id, group };
}

const ownGroup = (userId: string, groupId: string) => ({ groupId, OR: [{ brokerId: userId }, { brokerId: null, hostId: userId }] });

/** Đổi token: link cũ lập tức vô hiệu (khi lỡ gửi nhầm khách). Hạn dùng được giữ nguyên. Đơn ghép: trả token phiếu chung mới. */
export async function regenerateVoucherToken(userId: string, bookingId: string) {
  const { id, group } = await owned(userId, bookingId);
  if (group) {
    const token = randomUUID();
    const rows = await prisma.booking.findMany({ where: ownGroup(userId, group), select: { id: true } });
    await prisma.$transaction(rows.map((r) => prisma.booking.update({ where: { id: r.id }, data: { voucherToken: randomUUID(), groupVoucherToken: token } })));
    return token;
  }
  const b = await prisma.booking.update({ where: { id }, data: { voucherToken: randomUUID() }, select: { voucherToken: true } });
  return b.voucherToken;
}

/** days = null → bỏ hạn; số ngày > 0 → hết hạn sau N ngày kể từ bây giờ. */
export async function setVoucherExpiry(userId: string, bookingId: string, days: number | null, now = Date.now()) {
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 365)) throw new VoucherLinkError("Số ngày không hợp lệ (1–365)");
  const { id, group } = await owned(userId, bookingId);
  const at = days === null ? null : new Date(now + days * 86_400_000);
  await prisma.booking.updateMany({ where: group ? ownGroup(userId, group) : { id }, data: { voucherExpiresAt: at } });
  return at;
}

/** Sửa "Hình thức thuê" trên phiếu (rỗng = về mặc định). Đơn ghép: sửa trên phiếu chung. */
export async function setRentalLabel(userId: string, bookingId: string, label: string) {
  const { id, group } = await owned(userId, bookingId);
  const l = await getBookingForParty(userId, bookingId);
  if (!l || (l.booking.brokerId ?? l.booking.hostId ?? userId) !== userId) throw new VoucherLinkError("Chỉ người tạo booking mới sửa được");
  const value = label.trim().slice(0, 200) || null;
  await prisma.booking.updateMany({ where: group ? ownGroup(userId, group) : { id }, data: group ? { groupRentalLabel: value } : { rentalLabel: value } });
}

export const isVoucherExpired = (expiresAt: Date | null, now = Date.now()) => !!expiresAt && expiresAt.getTime() <= now;
