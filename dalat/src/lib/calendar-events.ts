// Lịch hiển thị theo CƠ SỞ: gom căn vào cơ sở, mô tả phần được thuê, gộp đơn nhiều căn thành một khối.
import { room } from "@/lib/rental-label";

export type CalUnit = { id: string; unitName: string; facilityId: string; facilityName: string; solo: boolean };
export type CalFacility = { id: string; name: string; units: CalUnit[] };

export function groupFacilities(units: CalUnit[]): CalFacility[] {
  const map = new Map<string, CalFacility>();
  for (const u of units) {
    const f = map.get(u.facilityId) ?? { id: u.facilityId, name: u.facilityName, units: [] };
    f.units.push(u);
    map.set(u.facilityId, f);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

/** "Nguyên căn" / "Nguyên căn Căn 3" / "phòng 201 (Căn 5)"; cơ sở một căn thì không nhắc tên căn. */
export function unitText(b: { bookingType: string; roomNames: string[]; manualRoomInfo?: string | null }, u: { unitName: string; solo: boolean }) {
  const tail = u.solo ? "" : ` (${u.unitName})`;
  if (b.roomNames.length) return b.roomNames.map(room).join(", ") + tail;
  const manual = b.manualRoomInfo?.trim();
  if (manual) return manual + tail;
  return u.solo ? "Nguyên căn" : `Nguyên căn ${u.unitName}`;
}

export type CalSource = {
  bookingId: string | null; groupId: string | null; facilityId: string; checkIn: Date; checkOut: Date; status: string;
  guestName: string | null; guestPhone: string | null; what: string;
};

/** Các dòng booking của cùng một đơn nhiều căn (cùng ngày, cùng trạng thái) thành một khối. */
export function mergeEvents(list: CalSource[]): CalSource[] {
  const map = new Map<string, CalSource>();
  list.forEach((e, i) => {
    const k = e.groupId && e.guestName !== null ? `${e.groupId}|${e.status}|${e.checkIn.getTime()}|${e.checkOut.getTime()}` : String(i);
    const cur = map.get(k);
    map.set(k, cur ? { ...cur, what: `${cur.what} + ${e.what}` } : e);
  });
  return [...map.values()];
}

/** Chữ trong ô lịch: "Cơ sở · phần thuê", tên khách, SĐT (mỗi thứ một dòng). Lịch người khác chỉ báo kín. */
export function eventText(e: CalSource, facilityName: string) {
  if (e.guestName === null) return `${facilityName} · Kín${e.what ? ` (${e.what})` : ""}`;
  return [`${facilityName} · ${e.what}`, e.guestName, e.guestPhone].filter(Boolean).join("\n");
}
