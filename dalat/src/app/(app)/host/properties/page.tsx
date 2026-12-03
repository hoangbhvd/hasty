import Link from "next/link";
import { PropertyCover } from "@/components/avatar";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { AREA_LABEL } from "@/lib/labels";
import { formatVnd } from "@/lib/format";
import { FacilityForm } from "@/components/facility-forms";
import { ActionButton } from "@/components/action-button";
import { deleteFacilityAction } from "../facilities/actions";

export default async function HostPropertiesPage() {
  const user = await requireUser();
  const facilities = await prisma.facility.findMany({
    where: { hostId: user.id },
    orderBy: { name: "asc" },
    include: { properties: { where: { sourceType: "HOST_MANAGED" }, orderBy: { name: "asc" }, include: { _count: { select: { rooms: true, media: true } } } } },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Cơ sở của tôi</h1>
        <p className="text-sm text-muted-foreground">Mỗi cơ sở (một địa chỉ) có nhiều căn, mỗi căn có nhiều phòng. Khách sạn cũng là một cơ sở.</p>
      </div>
      {facilities.map((f) => (
        <section key={f.id} className="space-y-3 rounded border-2 border-black bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">{f.name}</h2>
              <p className="text-sm text-muted-foreground">{f.address ?? "Chưa có địa chỉ"} · {f.properties.length} căn</p>
            </div>
            <Link href={`/host/properties/new?facilityId=${f.id}`} className="inline-flex h-11 items-center gap-1 brutal-btn bg-primary px-4 text-sm text-black">
              <Plus className="size-4" /> Thêm căn
            </Link>
          </div>
          {f.properties.length > 0 && (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {f.properties.map((p) => (
                <li key={p.id}>
                  <Link href={`/host/properties/${p.id}`} className="block space-y-1 overflow-hidden rounded border border-black bg-white shadow-brutal-sm md:brutal-card hover:bg-muted">
                    <PropertyCover url={p.coverImageUrl} name={p.name} className="border-0 border-b" />
                    <div className="space-y-1 p-4">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-sm text-muted-foreground">{AREA_LABEL[p.area]} · {p._count.rooms} phòng · {p._count.media} ảnh/video</div>
                      <div className="money-num text-sm">Net: {formatVnd(p.baseWeekdayNet)} / {formatVnd(p.baseWeekendNet)}</div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <details>
            <summary className="cursor-pointer text-sm font-medium underline">Sửa cơ sở</summary>
            <div className="mt-3 space-y-3">
              <FacilityForm id={f.id} defaults={{ name: f.name, address: f.address, googleMapsUrl: f.googleMapsUrl }} />
              {f.properties.length === 0 && <ActionButton action={deleteFacilityAction.bind(null, f.id)} confirm="Xoá cơ sở này?" className="bg-destructive">Xoá cơ sở</ActionButton>}
            </div>
          </details>
        </section>
      ))}
      <details className="rounded border border-black bg-white p-4" open={facilities.length === 0}>
        <summary className="cursor-pointer font-semibold">+ Thêm cơ sở mới (địa chỉ khác)</summary>
        <div className="mt-3"><FacilityForm /></div>
      </details>
    </div>
  );
}
