import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { MovePropertyForm } from "@/components/facility-forms";
import { hostFacilities } from "@/lib/facilities";
import { Collapse } from "@/components/collapse";
import { requireUser } from "@/lib/session";
import { getHostProperty } from "@/lib/access";
import { PropertyForm, type PropertyDefaults } from "@/components/property-form";
import { RoomsManager } from "@/components/rooms-manager";
import { SpecialPricesManager } from "@/components/special-prices-manager";
import { GalleryManager } from "@/components/gallery-manager";
import { loadGallery } from "@/lib/albums";
import { ImageUploader } from "@/components/image-uploader";
import { PropertyCover } from "@/components/avatar";
import { ActionButton } from "@/components/action-button";
import { formatVnd, parseDateOnly, todayVn, toDateOnly } from "@/lib/format";
import { TIER_LABEL } from "@/lib/labels";
import { r2Configured } from "@/lib/r2";
import { VoucherStudio } from "@/components/voucher-studio";
import { parseVoucherConfig } from "@/lib/voucher-config";
import { deletePropertyAction, updatePropertyAction } from "../actions";

export default async function EditPropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/.test(id) || !(await getHostProperty(user.id, id))) notFound();

  const [p, rooms, media, specials, recentBookings] = await Promise.all([
    prisma.property.findUniqueOrThrow({ where: { id } }),
    prisma.room.findMany({ where: { propertyId: id }, orderBy: { name: "asc" } }),
    prisma.propertyMedia.findMany({ where: { propertyId: id }, orderBy: { sortOrder: "asc" }, include: { room: true } }),
    prisma.specialPrice.findMany({
      where: { propertyId: id, date: { gte: parseDateOnly(todayVn())! } },
      orderBy: { date: "asc" },
      take: 200,
      include: { room: true },
    }),
    prisma.booking.findMany({ where: { propertyId: id }, orderBy: { createdAt: "desc" }, take: 8, select: { voucherToken: true, bookingCode: true, guestName: true } }),
  ]);

  const defaults: PropertyDefaults = {
    ...p,
    baseWeekdayNet: p.baseWeekdayNet ? Number(p.baseWeekdayNet) : null,
    baseWeekendNet: p.baseWeekendNet ? Number(p.baseWeekendNet) : null,
    amenities: p.amenities as PropertyDefaults["amenities"],
  };
  const gallery = (await loadGallery(id))!;
  const roomList = rooms.map((r) => ({
    id: r.id, name: r.name, maxGuests: r.maxGuests,
    baseWeekdayNet: r.baseWeekdayNet ? Number(r.baseWeekdayNet) : null,
    baseWeekendNet: r.baseWeekendNet ? Number(r.baseWeekendNet) : null,
  }));

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <Link href="/host/properties" className="text-sm text-muted-foreground">← Cơ sở của tôi</Link>
        <h1 className="text-2xl font-semibold">{p.name}</h1>
      </div>

      <div className="space-y-3">
      <Collapse title="Phòng trong căn" hint={rooms.length ? rooms.map((r) => r.name).join(", ") : "Chưa có phòng"} open>
        {!p.allowIndividualRooms && <p className="text-sm text-muted-foreground">Căn này chưa bật “Bán phòng lẻ”. Bật ở form trên nếu muốn bán theo phòng.</p>}
        <RoomsManager propertyId={id} rooms={roomList} />
      </Collapse>
      <Collapse title="Thông tin và giá" hint="Tên, giá, địa chỉ, tiện nghi">
        <MovePropertyForm propertyId={id} current={p.facilityId ?? ""} facilities={await hostFacilities(user.id)} />
        <PropertyForm action={updatePropertyAction.bind(null, id)} defaults={defaults} submitLabel="Lưu thay đổi" />
      </Collapse>
      <Collapse title="Ảnh và video" hint={`${media.length} ảnh/video`}>
        <div className="flex flex-wrap items-end gap-3">
          <PropertyCover url={p.coverImageUrl} name={p.name} className="w-40 shrink-0" />
          <ImageUploader kind="cover" propertyId={id} label={p.coverImageUrl ? "Đổi ảnh đại diện căn" : "Tải ảnh đại diện căn"} r2Ready={r2Configured()} />
        </div>
        <GalleryManager gallery={gallery} rooms={rooms.map((r) => ({ id: r.id, name: r.name }))} canEdit r2Ready={r2Configured()} coverUrl={p.coverImageUrl} />
      </Collapse>
      <Collapse title="Giá ngày lễ" hint="Giá riêng cho một số ngày">
        <SpecialPricesManager
          propertyId={id}
          rooms={rooms.map((r) => ({ id: r.id, name: r.name }))}
          rows={specials.map((s) => ({
            id: s.id, date: toDateOnly(s.date), roomName: s.room?.name ?? null,
            tier: s.brokerTier ? TIER_LABEL[s.brokerTier] : null, netPrice: formatVnd(s.netPrice),
          }))}
        />
      </Collapse>
      <Collapse title="Mẫu phiếu xác nhận" hint="Màu, logo, điều khoản gửi khách">
        <p className="text-sm text-muted-foreground">Phiếu xác nhận gửi khách (xuất PNG / PDF A4). Không bao giờ hiển thị giá Net.</p>
        <VoucherStudio
          propertyId={id}
          config={parseVoucherConfig(p.voucherConfig)}
          images={media.filter((m) => m.mediaType === "IMAGE").map((m) => ({ url: m.url }))}
          propertyName={p.name} address={p.address} r2Ready={r2Configured()}
          previews={recentBookings.map((x) => ({ token: x.voucherToken, label: `${x.bookingCode} · ${x.guestName}` }))}
        />
      </Collapse>
      </div>

      <section className="border-t pt-6">
        <ActionButton action={deletePropertyAction.bind(null, id)} confirm={`Xoá căn "${p.name}"? Không thể hoàn tác.`} className="bg-destructive">
          Xoá căn này
        </ActionButton>
      </section>
    </div>
  );
}
