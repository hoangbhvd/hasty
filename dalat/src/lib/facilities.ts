import { prisma } from "@/lib/db";

export class FacilityError extends Error {}

export type FacilityInput = { name: string; address: string | null; googleMapsUrl: string | null };

const own = async (hostId: string, id: string) => {
  const f = await prisma.facility.findFirst({ where: { id, hostId } });
  if (!f) throw new FacilityError("Không tìm thấy cơ sở");
  return f;
};

/** Địa chỉ và bản đồ của cơ sở (nếu đã nhập) áp cho mọi căn bên trong. */
const shared = (f: { address: string | null; googleMapsUrl: string | null }) => ({
  ...(f.address ? { address: f.address } : {}), ...(f.googleMapsUrl ? { googleMapsUrl: f.googleMapsUrl } : {}),
});

export async function saveFacility(hostId: string, id: string | null, input: FacilityInput) {
  if (input.name.trim().length < 2) throw new FacilityError("Nhập tên cơ sở");
  if (!id) return prisma.facility.create({ data: { ...input, hostId } });
  await own(hostId, id);
  const f = await prisma.facility.update({ where: { id }, data: input });
  await prisma.property.updateMany({ where: { facilityId: id, hostId }, data: shared(f) });
  return f;
}

export async function moveProperty(hostId: string, propertyId: string, facilityId: string) {
  const f = await own(hostId, facilityId);
  const r = await prisma.property.updateMany({ where: { id: propertyId, hostId, sourceType: "HOST_MANAGED" }, data: { facilityId, ...shared(f) } });
  if (!r.count) throw new FacilityError("Không tìm thấy căn");
}

export async function deleteFacility(hostId: string, id: string) {
  await own(hostId, id);
  if (await prisma.property.count({ where: { facilityId: id } })) throw new FacilityError("Cơ sở còn căn, hãy chuyển hoặc xoá căn trước");
  await prisma.facility.delete({ where: { id } });
}

export async function facilityFor(hostId: string, id: string) {
  const f = await own(hostId, id);
  return { facilityId: f.id, ...shared(f) };
}

export const hostFacilities = (hostId: string) => prisma.facility.findMany({ where: { hostId }, orderBy: { name: "asc" } });
