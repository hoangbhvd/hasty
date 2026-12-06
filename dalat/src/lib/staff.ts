// Phân quyền Co-host / Quản gia trên từng căn của chủ nhà (spec "Lịch Trống Tổng Quan & Phân quyền").
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

export type AccessRole = "BROKER" | "CO_HOST" | "CARETAKER";
/** Phạm vi cơ sở của liên kết: mọi cơ sở, hoặc chỉ những cơ sở được duyệt riêng (lấy kèm bằng LINK_SCOPE). */
export type LinkScope = { allFacilities?: true } | { allFacilities: boolean; facilities: { status: string; facility: { properties: { id: string }[] } }[] };
export type LinkLite = LinkScope & { accessRole: AccessRole; allowInstantBook: boolean; assignedPropertyIds: unknown; coHostSeesNet?: boolean };

/** `include` bắt buộc khi lấy liên kết để tính quyền. */
export const LINK_SCOPE = {
  facilities: { where: { status: "APPROVED" }, select: { status: true, facility: { select: { properties: { select: { id: true } } } } } },
} satisfies Prisma.HostBrokerLinkInclude;

/** Liên kết có bao gồm cơ sở chứa căn này không. */
export function coversProperty(link: LinkScope, propertyId: string) {
  return !("facilities" in link) || link.allFacilities || link.facilities.some((a) => a.status === "APPROVED" && a.facility.properties.some((p) => p.id === propertyId));
}

/** Điều kiện lọc: căn của chủ nhà mà CTV được xem (liên kết đã duyệt ở cơ sở đó, không phải quản gia). */
export function brokerSees(brokerId: string): Prisma.PropertyWhereInput {
  const link = { brokerId, status: "APPROVED" as const, accessRole: { not: "CARETAKER" as const } };
  return {
    sourceType: "HOST_MANAGED",
    OR: [
      { host: { hostLinks: { some: { ...link, allFacilities: true } } } },
      { facility: { access: { some: { status: "APPROVED", link } } } },
    ],
  };
}

/** Danh sách id căn được chỉ định; null = áp dụng cho mọi căn của chủ nhà. */
export function assignedIds(v: unknown): string[] | null {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null;
}

export type Effective = { role: AccessRole; /** Co-host được chủ nhà bật quyền xem giá Net */ seesNet?: boolean; /** được tạo booking CONFIRMED ngay (vẫn chạy khoá chống trùng) */ instant: boolean; /** quản gia ngoài phạm vi được chỉ định: không có quyền gì với căn này */ none?: boolean };

/**
 * Quyền hiệu lực của 1 liên kết (đã APPROVED) trên 1 căn.
 * CO_HOST/CARETAKER chỉ có hiệu lực ở các căn được chỉ định; căn khác: CO_HOST xuống thành CTV thường, quản gia không có quyền.
 */
export function effectiveAccess(link: LinkLite, propertyId: string): Effective {
  if (!coversProperty(link, propertyId)) return { role: "BROKER", instant: false, none: true };
  const ids = assignedIds(link.assignedPropertyIds);
  const inScope = ids === null || ids.includes(propertyId);
  if (link.accessRole === "CO_HOST" && inScope) return { role: "CO_HOST", instant: true, seesNet: !!link.coHostSeesNet };
  if (link.accessRole === "CARETAKER") return inScope ? { role: "CARETAKER", instant: false } : { role: "CARETAKER", instant: false, none: true };
  return { role: "BROKER", instant: link.allowInstantBook };
}

/** Quyền của user trên 1 căn của chủ nhà; null nếu chưa được duyệt cộng tác ở cơ sở đó. */
export async function accessOnProperty(userId: string, propertyId: string) {
  const p = await prisma.property.findUnique({ where: { id: propertyId }, select: { hostId: true, sourceType: true } });
  if (!p?.hostId || p.sourceType !== "HOST_MANAGED") return null;
  const link = await prisma.hostBrokerLink.findFirst({ where: { hostId: p.hostId, brokerId: userId, status: "APPROVED" }, include: LINK_SCOPE });
  if (!link || !coversProperty(link, propertyId)) return null;
  return { link, hostId: p.hostId, ...effectiveAccess(link, propertyId) };
}

/** Hành động trạng thái booking mỗi vai trò được làm (ngoài chủ nhà / CTV tạo đơn). */
export function staffMay(role: AccessRole, action: "CONFIRM" | "CHECK_IN" | "CHECK_OUT" | "CANCEL" | "CLEAN"): boolean {
  if (role === "CO_HOST") return true;
  if (role === "CARETAKER") return action === "CHECK_IN" || action === "CHECK_OUT" || action === "CLEAN";
  return false;
}
