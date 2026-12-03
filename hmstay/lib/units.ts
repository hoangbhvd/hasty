export type UnitRow = { id: string; parent_id: string | null; name: string; capacity: number; min_nights: number; active: boolean; description: string | null };
export type House<T extends UnitRow = UnitRow> = T & { rooms: T[] };

export const UNIT_COLS = "id, parent_id, name, capacity, min_nights, active, description";

/** Gom danh sách đơn vị (đã sắp theo thời điểm tạo) thành căn và phòng. */
export function toHouses<T extends UnitRow>(units: T[]): House<T>[] {
  return units.filter((u) => !u.parent_id).map((h) => ({ ...h, rooms: units.filter((u) => u.parent_id === h.id) }));
}

/** Cột lịch: từng phòng; căn không chia phòng là một cột. Chỉ lấy chỗ đang bán (lẻ hoặc nguyên căn). */
export function calendarColumns<T extends UnitRow>(units: T[]): { id: string; name: string }[] {
  return toHouses(units).flatMap((h) =>
    h.rooms.length ? h.rooms.filter((r) => r.active || h.active).map((r) => ({ id: r.id, name: `${h.name} – ${r.name}` }))
      : h.active ? [{ id: h.id, name: h.name }] : []);
}
