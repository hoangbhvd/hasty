import { z } from "zod";
import { prisma } from "@/lib/db";
import { facilityFor, type SharedInput } from "@/lib/facilities";
import { occupyingWhere } from "@/lib/availability";
import { normalizePhone } from "@/lib/phone";
import { AreaEnum, optMoney, optPhone, optText, optUrl } from "@/lib/validators";

export class ExternalPropertyError extends Error {}

export const externalSchema = z.object({
  name: z.string().trim().min(2, "Nhập tên homestay").max(120),
  area: z.preprocess((v) => (v === "" ? undefined : v), AreaEnum.optional()),
  externalHostName: optText,
  externalHostPhone: optPhone,
  baseWeekdayNet: optMoney,
  baseWeekendNet: optMoney,
  address: optText,
  googleMapsUrl: optUrl,
  caretakerPhone: optPhone,
  checkinGuide: optText,
  /** Chỉ dùng khi tạo: cơ sở chứa căn (bỏ trống = tự tạo / gắn theo địa chỉ) */
  facilityId: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
});

/** Đọc form (chỉ lấy giá trị chuỗi) và kiểm tra; ném ExternalPropertyError kèm thông báo đầu tiên nếu sai. */
export function parseExternalInput(raw: Record<string, unknown>) {
  const p = externalSchema.safeParse(Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string")));
  if (!p.success) throw new ExternalPropertyError(p.error.issues[0].message);
  return p.data;
}
export type ExternalInput = ReturnType<typeof parseExternalInput>;

const ph = (s?: string) => (s ? (normalizePhone(s) ?? s) : null);

/** Dữ liệu ghi xuống DB. Trường để trống sẽ xoá giá trị cũ (null) — người dùng chủ động xoá trong form. */
function toData(v: ExternalInput) {
  return {
    name: v.name,
    area: v.area,
    externalHostName: v.externalHostName ?? null,
    externalHostPhone: ph(v.externalHostPhone),
    baseWeekdayNet: v.baseWeekdayNet ?? null,
    baseWeekendNet: v.baseWeekendNet ?? null,
    address: v.address ?? null,
    googleMapsUrl: v.googleMapsUrl ?? null,
    caretakerPhone: ph(v.caretakerPhone),
    checkinGuide: v.checkinGuide ?? null,
  };
}

const inFacility = async (brokerId: string, id: string, data: SharedInput) => {
  try {
    return await facilityFor({ brokerId }, id, data);
  } catch {
    throw new ExternalPropertyError("Không tìm thấy cơ sở");
  }
};

export async function createExternalProperty(brokerId: string, v: ExternalInput) {
  const data = toData(v);
  const facility = v.facilityId ? await inFacility(brokerId, v.facilityId, data) : {};
  return prisma.property.create({
    data: {
      ...data, ...facility, sourceType: "BROKER_EXTERNAL", hostId: null, createdByBrokerId: brokerId,
      allowWholeUnit: true, allowIndividualRooms: false,
    },
  });
}

/** Chỉ CTV đã tạo mới sửa được, và chỉ với căn ngoài app (không bao giờ sửa được căn của Host). */
export async function updateExternalProperty(brokerId: string, propertyId: string, v: ExternalInput) {
  const owned = await prisma.property.findFirst({
    where: { id: propertyId, sourceType: "BROKER_EXTERNAL", createdByBrokerId: brokerId },
    select: { id: true, facilityId: true },
  });
  if (!owned) throw new ExternalPropertyError("Không tìm thấy homestay");
  const data = toData(v);
  const facility = owned.facilityId ? await inFacility(brokerId, owned.facilityId, data) : {};
  return prisma.property.update({ where: { id: propertyId }, data: { ...data, ...facility } });
}

/** Booking còn hiệu lực trùng khoảng ngày (căn ngoài không bị chặn, chỉ cảnh báo để CTV tự cân nhắc). */
export async function findOverlappingBookings(propertyId: string, checkIn: Date, checkOut: Date, now = new Date()) {
  return prisma.booking.findMany({
    where: { propertyId, ...occupyingWhere(checkIn, checkOut, now) },
    orderBy: { checkIn: "asc" },
    select: { id: true, bookingCode: true, guestName: true, status: true, checkIn: true, checkOut: true },
  });
}
