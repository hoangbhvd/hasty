import { prisma } from "@/lib/db";

export class FacilityError extends Error {}

export type FacilityInput = { name: string; address: string | null; googleMapsUrl: string | null };
/** Chủ nhà (chuỗi id) hoặc CTV quản lý homestay ngoài. */
export type Owner = string | { brokerId: string };

const ownerOf = (o: Owner) => (typeof o === "string" ? { hostId: o } : { createdByBrokerId: o.brokerId });
const propsOf = (o: Owner) => ({ ...ownerOf(o), sourceType: typeof o === "string" ? ("HOST_MANAGED" as const) : ("BROKER_EXTERNAL" as const) });

const own = async (o: Owner, id: string) => {
  const f = await prisma.facility.findFirst({ where: { id, ...ownerOf(o) } });
  if (!f) throw new FacilityError("Không tìm thấy cơ sở");
  return f;
};

/** Địa chỉ và bản đồ của cơ sở (nếu đã nhập) áp cho mọi căn bên trong. */
const shared = (f: { address: string | null; googleMapsUrl: string | null }) => ({
  ...(f.address ? { address: f.address } : {}), ...(f.googleMapsUrl ? { googleMapsUrl: f.googleMapsUrl } : {}),
});

export async function saveFacility(o: Owner, id: string | null, input: FacilityInput) {
  if (input.name.trim().length < 2) throw new FacilityError("Nhập tên cơ sở");
  if (!id) return prisma.facility.create({ data: { ...input, ...ownerOf(o) } });
  await own(o, id);
  const f = await prisma.facility.update({ where: { id }, data: input });
  await prisma.property.updateMany({ where: { facilityId: id, ...propsOf(o) }, data: shared(f) });
  return f;
}

export async function moveProperty(o: Owner, propertyId: string, facilityId: string) {
  const f = await own(o, facilityId);
  const r = await prisma.property.updateMany({ where: { id: propertyId, ...propsOf(o) }, data: { facilityId, ...shared(f) } });
  if (!r.count) throw new FacilityError("Không tìm thấy căn");
}

export async function deleteFacility(o: Owner, id: string) {
  await own(o, id);
  if (await prisma.property.count({ where: { facilityId: id } })) throw new FacilityError("Cơ sở còn căn, hãy chuyển hoặc xoá căn trước");
  await prisma.facility.delete({ where: { id } });
}

export async function facilityFor(o: Owner, id: string) {
  const f = await own(o, id);
  return { facilityId: f.id, ...shared(f) };
}

/**
 * Địa chỉ/bản đồ khi sửa một căn: cơ sở chỉ có căn này thì cơ sở đổi theo căn;
 * cơ sở nhiều căn thì căn theo cơ sở (sửa địa chỉ ở "Sửa cơ sở").
 */
export async function syncOnEdit(o: Owner, facilityId: string, data: { address: string | null; googleMapsUrl: string | null }) {
  const f = await own(o, facilityId);
  if ((await prisma.property.count({ where: { facilityId } })) <= 1) {
    await prisma.facility.update({ where: { id: facilityId }, data: { address: data.address, googleMapsUrl: data.googleMapsUrl } });
    return {};
  }
  return shared(f);
}

export const ownerFacilities = (o: Owner) => prisma.facility.findMany({ where: ownerOf(o), orderBy: { name: "asc" } });
export const hostFacilities = (hostId: string) => ownerFacilities(hostId);
