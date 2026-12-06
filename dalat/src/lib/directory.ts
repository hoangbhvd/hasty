// Chợ kết nối homestay (spec 9.2): CTV chưa liên kết chỉ thấy THÔNG TIN CƠ BẢN.
// KHÔNG trả về giá Net, lịch, SĐT quản gia, địa chỉ chi tiết, kho ảnh gốc.
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

export type LinkState = "NONE" | "PENDING" | "APPROVED" | "REJECTED" | "BLOCKED";
export type DirectoryItem = {
  id: string; facilityId: string; facilityName: string; name: string; cover: string | null; images: string[]; area: string; distanceKm: number | null; roadAccess: string;
  capacity: number; roomCount: number; allowWhole: boolean; allowRooms: boolean;
  amenities: { bbQ?: boolean; ac?: boolean; pet_friendly?: boolean; karaoke?: boolean; views?: string[] };
  priceRange: string | null; hostId: string; hostName: string; link: LinkState;
};
export type DirectoryFilter = { area?: string; road?: string; mode?: "whole" | "rooms"; bbq?: boolean; ac?: boolean; pet?: boolean; karaoke?: boolean };

const ROAD_ORDER = ["MOTORBIKE", "CAR_7", "CAR_16", "BUS_29"] as const;

/** Tên cơ sở cho người chưa liên kết: cơ sở đặt tên bằng địa chỉ thì thay bằng tên căn để không lộ địa chỉ. */
function publicName(p: { name: string; address: string | null; facility: { name: string; address: string | null } | null }) {
  const norm = (s?: string | null) => s?.trim().toLowerCase() || null;
  const n = norm(p.facility?.name);
  return !n || n === norm(p.facility?.address) || n === norm(p.address) ? p.name : p.facility!.name;
}

/** Gom các căn thành cơ sở (giữ thứ tự xuất hiện). */
export function groupDirectory(items: DirectoryItem[]): DirectoryItem[][] {
  const map = new Map<string, DirectoryItem[]>();
  for (const p of items) map.set(p.facilityId, [...(map.get(p.facilityId) ?? []), p]);
  return [...map.values()].sort((a, b) => a[0].facilityName.localeCompare(b[0].facilityName, "vi"));
}

export async function listDirectory(brokerId: string, f: DirectoryFilter = {}): Promise<DirectoryItem[]> {
  const and: Prisma.PropertyWhereInput[] = [];
  if (f.area) and.push({ area: f.area as never });
  const idx = ROAD_ORDER.indexOf(f.road as never);
  if (idx >= 0) and.push({ roadAccess: { in: [...ROAD_ORDER.slice(idx)] } });
  if (f.mode === "whole") and.push({ allowWholeUnit: true });
  if (f.mode === "rooms") and.push({ allowIndividualRooms: true });
  if (f.bbq) and.push({ amenities: { path: ["bbQ"], equals: true } });
  if (f.ac) and.push({ amenities: { path: ["ac"], equals: true } });
  if (f.pet) and.push({ amenities: { path: ["pet_friendly"], equals: true } });
  if (f.karaoke) and.push({ amenities: { path: ["karaoke"], equals: true } });

  // select tường minh: không bao giờ trả ra giá Net, địa chỉ, SĐT, link bản đồ…
  const props = await prisma.property.findMany({
    where: { sourceType: "HOST_MANAGED", isPublicDirectory: true, hostId: { not: brokerId }, AND: and },
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, coverImageUrl: true, area: true, distanceToMarketKm: true, roadAccess: true,
      allowWholeUnit: true, allowIndividualRooms: true, amenities: true, publicPriceRange: true, hostId: true,
      host: { select: { fullName: true } },
      address: true, // chỉ để lọc tên cơ sở, không trả ra ngoài
      facility: { select: { id: true, name: true, address: true } },
      rooms: { select: { maxGuests: true } },
      media: { where: { mediaType: "IMAGE", roomId: null }, orderBy: { sortOrder: "asc" }, take: 5, select: { url: true } },
    },
  });
  const links = await prisma.hostBrokerLink.findMany({
    where: { brokerId, hostId: { in: [...new Set(props.flatMap((p) => (p.hostId ? [p.hostId] : [])))] } },
    select: { hostId: true, status: true, allFacilities: true, facilities: { select: { facilityId: true, status: true } } },
  });
  const byHost = new Map(links.map((l) => [l.hostId, l]));
  /** Trạng thái cộng tác của CTV ở cơ sở này. */
  const state = (hostId: string, facilityId: string): LinkState => {
    const l = byHost.get(hostId);
    if (!l) return "NONE";
    if (l.status === "BLOCKED" || l.allFacilities) return l.status;
    const a = l.facilities.find((x) => x.facilityId === facilityId);
    if (!a) return "NONE";
    return a.status === "APPROVED" && l.status !== "APPROVED" ? "PENDING" : a.status;
  };
  return props.map((p) => ({
    id: p.id, facilityId: p.facility?.id ?? p.id, facilityName: publicName(p), name: p.name, cover: p.coverImageUrl, images: p.media.map((m) => m.url), area: p.area, distanceKm: p.distanceToMarketKm, roadAccess: p.roadAccess,
    capacity: p.rooms.reduce((s, r) => s + r.maxGuests, 0), roomCount: p.rooms.length, allowWhole: p.allowWholeUnit, allowRooms: p.allowIndividualRooms,
    amenities: (p.amenities ?? {}) as DirectoryItem["amenities"], priceRange: p.publicPriceRange, hostId: p.hostId ?? "", hostName: p.host?.fullName ?? "",
    link: state(p.hostId ?? "", p.facility?.id ?? p.id),
  }));
}

export async function getDirectoryItem(brokerId: string, id: string): Promise<DirectoryItem | null> {
  return (await listDirectory(brokerId)).find((p) => p.id === id) ?? null;
}
