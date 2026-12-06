import { prisma } from "@/lib/db";
import type { DalatArea, Facility } from "@/generated/prisma/client";

export class FacilityError extends Error {}

export type FacilityInput = {
  name: string; address: string | null; googleMapsUrl: string | null;
  area?: DalatArea; ownerName?: string | null; ownerPhone?: string | null; caretakerPhone?: string | null;
};
/** Chủ nhà (chuỗi id) hoặc CTV quản lý homestay ngoài. */
export type Owner = string | { brokerId: string };

const ownerOf = (o: Owner) => (typeof o === "string" ? { hostId: o } : { createdByBrokerId: o.brokerId });
const propsOf = (o: Owner) => ({ ...ownerOf(o), sourceType: typeof o === "string" ? ("HOST_MANAGED" as const) : ("BROKER_EXTERNAL" as const) });

const own = async (o: Owner, id: string) => {
  const f = await prisma.facility.findFirst({ where: { id, ...ownerOf(o) } });
  if (!f) throw new FacilityError("Không tìm thấy cơ sở");
  return f;
};

/** Trường chung: tên ở căn → giá trị tương ứng ở cơ sở. */
const FROM = {
  area: (f: Facility) => f.area,
  address: (f: Facility) => f.address,
  googleMapsUrl: (f: Facility) => f.googleMapsUrl,
  externalHostName: (f: Facility) => f.ownerName,
  externalHostPhone: (f: Facility) => f.ownerPhone,
  caretakerPhone: (f: Facility) => f.caretakerPhone,
} as const;
export type SharedKey = keyof typeof FROM;
export const SHARED_KEYS = Object.keys(FROM) as SharedKey[];
export type SharedInput = { area?: DalatArea | null; address?: string | null; googleMapsUrl?: string | null; externalHostName?: string | null; externalHostPhone?: string | null; caretakerPhone?: string | null };

/** Giá trị của cơ sở cho mọi trường chung, trừ những trường căn đã sửa riêng. */
function inherited(f: Facility, keep: string[] = []) {
  return Object.fromEntries(SHARED_KEYS.filter((k) => !keep.includes(k)).map((k) => [k, FROM[k](f)])) as SharedInput & { area?: DalatArea };
}

/** Form của căn: ô để trống (hoặc giống cơ sở) = theo cơ sở; khác đi = sửa riêng cho căn. */
function resolve(f: Facility, input: SharedInput) {
  const ownFields: string[] = [];
  const data = inherited(f) as Record<string, unknown>;
  for (const k of SHARED_KEYS) {
    const v = input[k];
    if (v && v !== FROM[k](f)) { data[k] = v; ownFields.push(k); }
  }
  return { ...(data as SharedInput & { area?: DalatArea }), ownFields };
}

export async function saveFacility(o: Owner, id: string | null, input: FacilityInput) {
  if (input.name.trim().length < 2) throw new FacilityError("Nhập tên cơ sở");
  if (!id) return prisma.facility.create({ data: { ...input, ...ownerOf(o) } });
  await own(o, id);
  return prisma.$transaction(async (tx) => {
    const f = await tx.facility.update({ where: { id }, data: input });
    for (const p of await tx.property.findMany({ where: { facilityId: id, ...propsOf(o) }, select: { id: true, ownFields: true } })) {
      await tx.property.update({ where: { id: p.id }, data: inherited(f, p.ownFields) });
    }
    return f;
  });
}

export async function moveProperty(o: Owner, propertyId: string, facilityId: string) {
  const f = await own(o, facilityId);
  const p = await prisma.property.findFirst({ where: { id: propertyId, ...propsOf(o) }, select: { ownFields: true } });
  if (!p) throw new FacilityError("Không tìm thấy căn");
  await prisma.property.update({ where: { id: propertyId }, data: { facilityId, ...inherited(f, p.ownFields) } });
}

export async function deleteFacility(o: Owner, id: string) {
  await own(o, id);
  if (await prisma.property.count({ where: { facilityId: id } })) throw new FacilityError("Cơ sở còn căn, hãy chuyển hoặc xoá căn trước");
  await prisma.facility.delete({ where: { id } });
}

/** Chủ nhà bật / tắt việc CTV nhìn thấy cơ sở trong danh sách tìm cơ sở (áp cho mọi căn của cơ sở). */
export async function setFacilityPublic(hostId: string, id: string, on: boolean) {
  await own(hostId, id);
  await prisma.property.updateMany({ where: { facilityId: id, ...propsOf(hostId) }, data: { isPublicDirectory: on } });
}

/** Dữ liệu ghi vào một căn thuộc cơ sở `id` (khi tạo hoặc sửa căn). */
export async function facilityFor(o: Owner, id: string, input: SharedInput) {
  const f = await own(o, id);
  return { facilityId: f.id, ...resolve(f, input) };
}

export const ownerFacilities = (o: Owner) => prisma.facility.findMany({ where: ownerOf(o), orderBy: { name: "asc" } });
export const hostFacilities = (hostId: string) => ownerFacilities(hostId);
