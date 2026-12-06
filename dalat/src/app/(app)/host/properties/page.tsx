import Link from "next/link";
import { PropertyCover } from "@/components/avatar";
import { ChevronRight, Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { formatVnd } from "@/lib/format";
import { FacilityForm } from "@/components/facility-forms";
import { ActionButton } from "@/components/action-button";
import { deleteFacilityAction, setFacilityPublicAction } from "../facilities/actions";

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
        <p className="text-sm text-muted-foreground">Cơ sở → Căn → Phòng</p>
      </div>
      {facilities.map((f) => (
        <section key={f.id} className="space-y-3 rounded border-2 border-black bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">{f.name}</h2>
              <p className="text-sm text-muted-foreground">{f.address ?? "Chưa có địa chỉ"}{f.properties.length > 1 ? ` · ${f.properties.length} căn` : ""}</p>
            </div>
            <Link href={`/host/properties/new?facilityId=${f.id}`} className="inline-flex h-11 items-center gap-1 brutal-btn bg-primary px-4 text-sm text-black">
              <Plus className="size-4" /> Thêm căn
            </Link>
          </div>
          {/* cơ sở một căn: cơ sở chính là căn, mở thẳng */}
          {f.properties.length === 1 && (
            <Link href={`/host/properties/${f.properties[0].id}`} className="flex items-center gap-3 rounded border border-black p-2 hover:bg-muted">
              <PropertyCover url={f.properties[0].coverImageUrl} name={f.name} className="w-16 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Phòng, giá, ảnh</span>
                <span className="money-num block truncate text-sm text-muted-foreground">{f.properties[0]._count.rooms} phòng{f.properties[0].baseWeekdayNet ? ` · ${formatVnd(f.properties[0].baseWeekdayNet)}` : ""}</span>
              </span>
              <ChevronRight className="size-5 shrink-0" />
            </Link>
          )}
          {f.properties.length > 1 && (
            <ul className="divide-y divide-black/20 rounded border border-black">
              {f.properties.map((p) => (
                <li key={p.id}>
                  <Link href={`/host/properties/${p.id}`} className="flex items-center gap-3 p-2 hover:bg-muted">
                    <PropertyCover url={p.coverImageUrl} name={p.name} className="w-16 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.name}</span>
                      <span className="money-num block truncate text-sm text-muted-foreground">{p._count.rooms} phòng{p.baseWeekdayNet ? ` · ${formatVnd(p.baseWeekdayNet)}` : ""}</span>
                    </span>
                    <ChevronRight className="size-5 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {f.properties.length > 0 && <Visibility id={f.id} shown={f.properties.filter((p) => p.isPublicDirectory).length} total={f.properties.length} />}
          <Link href={`/host/facilities/${f.id}/template`} className="block text-sm font-medium underline">Mẫu phiếu xác nhận</Link>
          <details>
            <summary className="cursor-pointer text-sm font-medium underline">Sửa cơ sở</summary>
            <div className="mt-3 space-y-3">
              <FacilityForm id={f.id} defaults={{ name: f.name, area: f.area, address: f.address, googleMapsUrl: f.googleMapsUrl, ownerName: f.ownerName, ownerPhone: f.ownerPhone, caretakerPhone: f.caretakerPhone }} />
              {f.properties.length === 0 && <ActionButton action={deleteFacilityAction.bind(null, "host", f.id)} confirm="Xoá cơ sở này?" className="bg-destructive">Xoá cơ sở</ActionButton>}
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

/** Cho cộng tác viên thấy cơ sở trong danh sách "Tìm cơ sở" để xin cộng tác. */
function Visibility({ id, shown, total }: { id: string; shown: number; total: number }) {
  const on = shown > 0;
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 rounded border border-black p-3 ${on ? "bg-status-confirmed-bg" : "bg-muted"}`}>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{on ? "👁 Cộng tác viên đang thấy cơ sở này" : "🙈 Đang ẩn với cộng tác viên"}</p>
        <p className="text-xs text-black/60">
          {on ? `${shown < total ? `Hiện ${shown}/${total} căn. ` : ""}Họ chỉ thấy thông tin cơ bản và gửi yêu cầu cộng tác để bạn duyệt.` : "Cộng tác viên chưa liên kết không tìm thấy cơ sở này."}
        </p>
      </div>
      <ActionButton action={setFacilityPublicAction.bind(null, id, !on)} className="h-11">{on ? "Ẩn đi" : "Cho CTV thấy"}</ActionButton>
    </div>
  );
}
