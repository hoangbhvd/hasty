/** Căn/phòng của cơ sở CTV tự quản (lưu dạng JSON). Khoá của booking: "Căn" (nguyên căn) hoặc "Căn – Phòng". */
export type MyHouse = { name: string; rooms: string[] };
export const SEP = " – ";
export const roomKey = (house: string, room: string) => house + SEP + room;
export const keyLabel = (k: string) => (k.includes(SEP) ? k : `Nguyên ${k}`);
/** Hai lựa chọn có chiếm chỗ của nhau không: trùng nhau, hoặc nguyên căn với phòng trong căn đó. */
export const clashes = (a: string, b: string) => a === b || a.startsWith(b + SEP) || b.startsWith(a + SEP);
export const cleanName = (s: string) => s.replace(/[–,]/g, "-").trim().slice(0, 60);
