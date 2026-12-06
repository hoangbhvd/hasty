import Link from "next/link";
import { PropertyCover } from "@/components/avatar";
import { CollabButton } from "@/components/collab-button";
import { AREA_LABEL, ROAD_LABEL } from "@/lib/labels";
import type { DirectoryItem } from "@/lib/directory";

export function amenityTags(a: DirectoryItem["amenities"]) {
  return [a.bbQ && "BBQ", a.ac && "Máy lạnh", a.pet_friendly && "Thú cưng", a.karaoke && "Karaoke", ...(a.views ?? []).map((v) => `View ${v}`)].filter(Boolean) as string[];
}

export function sellMode(p: Pick<DirectoryItem, "allowWhole" | "allowRooms">) {
  return p.allowWhole && p.allowRooms ? "Nguyên căn & phòng lẻ" : p.allowRooms ? "Phòng lẻ" : "Nguyên căn";
}

export function DirectoryCard({ p }: { p: DirectoryItem }) {
  const tags = amenityTags(p.amenities);
  return (
    <li className="overflow-hidden rounded border border-black bg-white shadow-brutal-sm md:brutal-card">
      <Link href={`/broker/discover/${p.id}`} className="block">
        <PropertyCover url={p.cover ?? p.images[0]} name={p.name} className="border-0 border-b" />
        <div className="space-y-1 p-3">
          <div className="font-semibold">{p.name}</div>
          <div className="text-sm text-muted-foreground">
            {AREA_LABEL[p.area as keyof typeof AREA_LABEL]}{p.distanceKm != null ? ` · ${p.distanceKm} km tới chợ` : ""} · {ROAD_LABEL[p.roadAccess as keyof typeof ROAD_LABEL]}
          </div>
          <div className="text-sm">{sellMode(p)}{p.capacity ? ` · ${p.capacity} khách` : ""}{p.roomCount ? ` · ${p.roomCount} phòng` : ""}</div>
          {tags.length > 0 && <div className="text-xs text-muted-foreground">{tags.join(" · ")}</div>}
          <div className="money-num text-sm font-medium">{p.priceRange ?? "Liên hệ chủ nhà"}</div>
        </div>
      </Link>
      <div className="border-t border-black p-3"><CollabButton hostId={p.hostId} facilityId={p.facilityId} link={p.link} /></div>
    </li>
  );
}

/** Cơ sở nhiều căn: một thẻ, một nút xin cộng tác cho cả cơ sở. */
export function DirectoryFacilityCard({ units }: { units: DirectoryItem[] }) {
  const first = units[0];
  const cover = units.map((u) => u.cover ?? u.images[0]).find(Boolean);
  const capacity = units.reduce((s, u) => s + u.capacity, 0);
  const rooms = units.reduce((s, u) => s + u.roomCount, 0);
  return (
    <li className="overflow-hidden rounded border border-black bg-white shadow-brutal-sm md:brutal-card">
      <PropertyCover url={cover} name={first.facilityName} className="border-0 border-b" />
      <div className="space-y-1 p-3">
        <div className="font-semibold">{first.facilityName}</div>
        <div className="text-sm text-muted-foreground">{AREA_LABEL[first.area as keyof typeof AREA_LABEL]} · Chủ nhà: {first.hostName}</div>
        <div className="text-sm">{units.length} căn{capacity ? ` · ${capacity} khách` : ""}{rooms ? ` · ${rooms} phòng` : ""}</div>
      </div>
      <ul className="divide-y divide-black/20 border-t border-black text-sm">
        {units.map((u) => (
          <li key={u.id}>
            <Link href={`/broker/discover/${u.id}`} className="flex min-h-11 items-center justify-between gap-2 px-3 py-1 hover:bg-muted">
              <span className="min-w-0 truncate font-medium">{u.name}</span>
              <span className="money-num shrink-0 text-xs text-muted-foreground">{u.priceRange ?? "Xem chi tiết"} ›</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="border-t border-black p-3"><CollabButton hostId={first.hostId} facilityId={first.facilityId} link={first.link} /></div>
    </li>
  );
}
