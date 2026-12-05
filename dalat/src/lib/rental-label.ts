type Part = { bookingType: string; manualRoomInfo?: string | null; property: { name: string; solo?: boolean }; rooms: { room: { name: string } }[] };

/** Cơ sở chỉ có một căn thì cơ sở chính là căn: không nhắc tên căn nữa. */
export const isSolo = (f: { _count: { properties: number } } | null | undefined) => !!f && f._count.properties <= 1;
export const placeName = (p: { name: string; facility?: { name: string; _count: { properties: number } } | null }) => (isSolo(p.facility) ? p.facility!.name : p.name);

export const room = (n: string) => (/^phòng/i.test(n.trim()) ? n.trim() : `phòng ${n.trim()}`);

/** "Căn 3" (nguyên căn), "phòng 201, phòng 202 (Căn 5)" (phòng lẻ). */
function part(b: Part): string {
  if (b.property.solo) return b.rooms.length ? b.rooms.map((r) => room(r.room.name)).join(", ") : b.manualRoomInfo?.trim() || "Nguyên căn";
  if (b.bookingType === "ROOMS" && b.rooms.length) return `${b.rooms.map((r) => room(r.room.name)).join(", ")} (${b.property.name})`;
  if (b.bookingType !== "ROOMS" && b.manualRoomInfo?.trim()) return `${b.property.name}: ${b.manualRoomInfo.trim()}`;
  return b.property.name;
}

/** Hình thức thuê mặc định: liệt kê căn nguyên trước rồi tới phòng lẻ, nối bằng " + ". */
export function defaultRentalLabel(list: Part[]): string {
  return [...list].sort((a, b) => Number(a.bookingType === "ROOMS") - Number(b.bookingType === "ROOMS") || a.property.name.localeCompare(b.property.name, "vi"))
    .map(part).join(" + ");
}
