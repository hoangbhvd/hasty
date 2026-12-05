import { prisma } from "@/lib/db";
import { calendarWhere } from "@/lib/availability";
import { effectiveAccess } from "@/lib/staff";
import { roomLabel } from "@/lib/room-label";
import { isSolo, placeName } from "@/lib/rental-label";
import { facilityColors, unitText, type CalUnit } from "@/lib/calendar-events";

export type CalProperty = CalUnit & { name: string; kind: "EXTERNAL" | "LINKED" };
export type CalBlock = {
  /** id booking để mở chi tiết: của CTV, hoặc mọi booking ở căn CTV là Co-host (null nếu là lịch kín) */
  bookingId: string | null;
  propertyId: string;
  checkIn: Date;
  checkOut: Date;
  status: string;
  /** Tên / SĐT khách — chỉ có với booking của chính CTV hoặc mọi booking ở căn mà CTV là Co-host */
  guestName: string | null;
  guestPhone: string | null;
  /** "Nguyên căn" hoặc tên các phòng, cách nhau dấu phẩy (chỉ có khi thấy chi tiết booking) */
  rooms: string | null;
  /** Phần được thuê để ghi trên ô lịch; lịch kín chỉ có tên căn (rỗng nếu cơ sở một căn) */
  what: string;
  groupId: string | null;
};

const SELECT = { id: true, name: true, facility: { select: { id: true, name: true, _count: { select: { properties: true } } } } } as const;
type Row = { id: string; name: string; facility: { id: string; name: string; _count: { properties: number } } | null };
const unit = (p: Row, kind: CalProperty["kind"]): CalProperty => ({
  id: p.id, name: placeName(p), unitName: p.name, kind,
  facilityId: p.facility?.id ?? p.id, facilityName: p.facility?.name ?? p.name, solo: !p.facility || isSolo(p.facility),
});

/** Homestay CTV xem được: căn ngoài của mình + căn của chủ nhà đã duyệt liên kết. */
export async function calendarProperties(brokerId: string): Promise<CalProperty[]> {
  const [mine, linked] = await Promise.all([
    prisma.property.findMany({ where: { sourceType: "BROKER_EXTERNAL", createdByBrokerId: brokerId }, orderBy: { name: "asc" }, select: SELECT }),
    prisma.property.findMany({
      where: { sourceType: "HOST_MANAGED", host: { hostLinks: { some: { brokerId, status: "APPROVED", accessRole: { not: "CARETAKER" } } } } },
      orderBy: { name: "asc" }, select: SELECT,
    }),
  ]);
  return [...mine.map((p) => unit(p, "EXTERNAL")), ...linked.map((p) => unit(p, "LINKED"))];
}

/** Màu đại diện từng cơ sở CTV thấy được, gán theo ngày tạo cơ sở. */
export async function brokerFacilityColors(facilityIds: string[]) {
  const rows = await prisma.facility.findMany({ where: { id: { in: facilityIds } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
  return facilityColors(rows.map((r) => r.id));
}

/** Lịch chiếm của các homestay đã chọn. Booking của người khác chỉ hiện là "kín" (không tên khách, không id). */
export async function calendarBlocks(brokerId: string, propertyIds: string[], from: Date, to: Date, now: Date): Promise<CalBlock[]> {
  if (propertyIds.length === 0) return [];
  const units = new Map((await calendarProperties(brokerId)).map((p) => [p.id, p]));
  const ids = propertyIds.filter((id) => units.has(id));
  if (ids.length === 0) return [];
  // Căn mà CTV là Co-host (trong phạm vi được giao): thấy tên + SĐT khách của mọi booking
  const links = await prisma.hostBrokerLink.findMany({ where: { brokerId, status: "APPROVED" } });
  const props = await prisma.property.findMany({ where: { id: { in: ids }, sourceType: "HOST_MANAGED" }, select: { id: true, hostId: true } });
  const coHost = new Set(props.filter((p) => {
    const l = links.find((x) => x.hostId === p.hostId);
    return l && effectiveAccess(l, p.id).role === "CO_HOST";
  }).map((p) => p.id));
  const rows = await prisma.booking.findMany({
    where: { propertyId: { in: ids }, ...calendarWhere(from, to, now) },
    orderBy: { checkIn: "asc" },
    select: {
      id: true, propertyId: true, brokerId: true, groupId: true, checkIn: true, checkOut: true, status: true, guestName: true, guestPhone: true,
      bookingType: true, manualRoomInfo: true, rooms: { select: { room: { select: { name: true } } } },
    },
  });
  return rows.flatMap((b): CalBlock[] => {
    const own = b.brokerId === brokerId;
    if (own || coHost.has(b.propertyId)) return [{ bookingId: b.id, propertyId: b.propertyId, checkIn: b.checkIn, checkOut: b.checkOut, status: b.status, guestName: b.guestName, guestPhone: b.guestPhone, rooms: roomLabel(b), groupId: b.groupId, what: unitText({ ...b, roomNames: b.rooms.map((r) => r.room.name) }, units.get(b.propertyId)!) }];
    if (b.status === "CHECKED_OUT") return []; // booking đã xong của người khác: không còn là lịch bận
    return [{ bookingId: null, propertyId: b.propertyId, checkIn: b.checkIn, checkOut: b.checkOut, status: "BUSY", guestName: null, guestPhone: null, rooms: null, groupId: null, what: units.get(b.propertyId)!.solo ? "" : units.get(b.propertyId)!.unitName }];
  });
}

/** `p` trên URL: vắng = chọn tất cả; "-" = không chọn căn nào; còn lại là danh sách id cách nhau dấu phẩy. */
export function parseSelected(p: string | undefined, all: { id: string }[]): string[] {
  if (p === undefined) return all.map((x) => x.id);
  if (p === "-") return [];
  const want = new Set(p.split(",").filter(Boolean));
  return all.filter((x) => want.has(x.id)).map((x) => x.id);
}
export const selectedParam = (ids: string[], all: { id: string }[]) =>
  ids.length === all.length ? undefined : ids.length === 0 ? "-" : ids.join(",");
