import Link from "next/link";
import { Collapse } from "@/components/collapse";
import { FacilityForm } from "@/components/facility-forms";
import { ActionButton } from "@/components/action-button";
import { deleteFacilityAction } from "@/app/(app)/host/facilities/actions";
import { PropertyCover } from "@/components/avatar";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { AddExternalButton } from "@/components/add-external-button";
import { AREA_LABEL } from "@/lib/labels";
import { formatVnd } from "@/lib/format";

export default async function BrokerPropertiesPage() {
  const user = await requireUser();
  const [facilities, linked] = await Promise.all([
    prisma.facility.findMany({
      where: { createdByBrokerId: user.id },
      orderBy: { name: "asc" },
      include: { properties: { where: { sourceType: "BROKER_EXTERNAL" }, orderBy: { name: "asc" }, include: { _count: { select: { rooms: true } } } } },
    }),
    prisma.property.findMany({
      where: { sourceType: "HOST_MANAGED", host: { hostLinks: { some: { brokerId: user.id, status: "APPROVED", accessRole: { not: "CARETAKER" } } } } },
      orderBy: { name: "asc" },
      include: { host: { select: { fullName: true } } },
    }),
  ]);

  // chỉ gửi xuống trình duyệt các trường form cần
  const options = facilities.map((f) => ({ id: f.id, name: f.name, area: f.area, address: f.address, googleMapsUrl: f.googleMapsUrl, ownerName: f.ownerName, ownerPhone: f.ownerPhone, caretakerPhone: f.caretakerPhone }));

  const Card = ({ p, sub }: { p: (typeof linked)[number]; sub: string }) => (
    <li>
      <Link href={`/broker/properties/${p.id}`} className="block overflow-hidden rounded border border-black bg-white shadow-brutal-sm md:brutal-card hover:bg-muted">
        <PropertyCover url={p.coverImageUrl} name={p.name} className="border-0 border-b" />
        <div className="space-y-1 p-4">
          <div className="font-medium">{p.name}</div>
          <div className="text-sm text-muted-foreground">{AREA_LABEL[p.area]} · {sub}</div>
          {(p.baseWeekdayNet || p.baseWeekendNet) && <div className="money-num text-sm">Net: {[p.baseWeekdayNet, p.baseWeekendNet].filter(Boolean).map((n) => formatVnd(n)).join(" / ")}</div>}
        </div>
      </Link>
    </li>
  );

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Homestay</h1>
        <AddExternalButton facilities={options} />
      </div>

      <Link href="/broker/discover" className="brutal-btn flex min-h-12 items-center justify-center bg-primary px-4 text-sm font-semibold text-black">🤝 Tìm cơ sở để xin cộng tác</Link>

      <section className="space-y-3">
        <h2 className="font-semibold">Của tôi (ngoài hệ thống)</h2>
        {facilities.length === 0 && <p className="text-sm text-muted-foreground">Chưa có homestay ngoài nào.</p>}
        {facilities.map((f) => (
          <div key={f.id} className="space-y-2 rounded border-2 border-black bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold">{f.name}</h3>
                <p className="text-sm text-muted-foreground">{f.address ?? "Chưa có địa chỉ"}</p>
              </div>
              <AddExternalButton label="+ Thêm căn" facilities={options} facilityId={f.id} />
            </div>
            {f.properties.length > 0 && (
              <ul className="divide-y divide-black/20 rounded border border-black">
                {f.properties.map((p) => (
                  <li key={p.id}>
                    <Link href={`/broker/properties/${p.id}`} className="flex items-center gap-3 p-2 hover:bg-muted">
                      <PropertyCover url={p.coverImageUrl} name={p.name} className="w-16 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className="money-num block truncate text-sm text-muted-foreground">{p._count.rooms} phòng{p.baseWeekdayNet ? ` · ${formatVnd(p.baseWeekdayNet)}` : ""}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link href={`/broker/facilities/${f.id}/template`} className="block text-sm font-medium underline">Mẫu phiếu xác nhận</Link>
            <Collapse title="Sửa cơ sở">
              <FacilityForm as="broker" id={f.id} defaults={options.find((x) => x.id === f.id)} />
              {f.properties.length === 0 && <ActionButton action={deleteFacilityAction.bind(null, "broker", f.id)} confirm="Xoá cơ sở này?" className="bg-destructive">Xoá cơ sở</ActionButton>}
            </Collapse>
          </div>
        ))}
        <Collapse title="+ Thêm cơ sở mới"><FacilityForm as="broker" /></Collapse>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Từ chủ nhà đã liên kết</h2>
        {linked.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có chủ nhà nào duyệt bạn. Mở link mời của chủ nhà để gửi yêu cầu liên kết.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {linked.map((p) => <Card key={p.id} p={p} sub={p.host?.fullName ?? ""} />)}
          </ul>
        )}
      </section>
    </div>
  );
}
