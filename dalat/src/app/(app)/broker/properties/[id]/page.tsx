import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { Collapse } from "@/components/collapse";
import { RoomsManager } from "@/components/rooms-manager";
import { MovePropertyForm } from "@/components/facility-forms";
import { ownerFacilities } from "@/lib/facilities";
import { requireUser } from "@/lib/session";
import { getBrokerVisibleProperty } from "@/lib/access";
import { GalleryManager } from "@/components/gallery-manager";
import { loadGallery } from "@/lib/albums";
import { ImageUploader } from "@/components/image-uploader";
import { PropertyCover } from "@/components/avatar";
import { ActionButton } from "@/components/action-button";
import { AREA_LABEL, ROAD_LABEL, SLOPE_LABEL } from "@/lib/labels";
import { formatVnd } from "@/lib/format";
import { r2Configured } from "@/lib/r2";
import { VoucherStudio } from "@/components/voucher-studio";
import { parseVoucherConfig } from "@/lib/voucher-config";
import { deleteExternalPropertyAction } from "../actions";
import { openChatAction } from "@/app/(app)/chat-actions";
import { BookingList, bookingInclude, toRow } from "@/components/booking-list";
import { EditExternalButton } from "@/components/add-external-button";

type Amen = { bbQ?: boolean; ac?: boolean; pet_friendly?: boolean; karaoke?: boolean; views?: string[] };

export default async function BrokerPropertyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ album?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const visible = await getBrokerVisibleProperty(user.id, id);
  if (!visible) notFound();

  const [p, rooms, media] = await Promise.all([
    prisma.property.findUniqueOrThrow({ where: { id }, include: { host: { select: { fullName: true } } } }),
    prisma.room.findMany({ where: { propertyId: id }, orderBy: { name: "asc" } }),
    prisma.propertyMedia.findMany({ where: { propertyId: id }, orderBy: { sortOrder: "asc" }, include: { room: true } }),
  ]);
  const gallery = (await loadGallery(id))!;
  const external = p.sourceType === "BROKER_EXTERNAL";
  const rawBookings = external
    ? await prisma.booking.findMany({ where: { propertyId: id, brokerId: user.id }, orderBy: { checkIn: "desc" }, take: 100, include: bookingInclude })
    : [];
  const bookings = rawBookings.map(toRow);
  const recentBookings = [...rawBookings].sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime()).slice(0, 8);
  const upcoming = bookings.filter((b) => ["HOLDING", "CONFIRMED", "CHECKED_IN"].includes(b.status)).reverse();
  const past = bookings.filter((b) => ["CHECKED_OUT", "CANCELLED"].includes(b.status));
  const am = (p.amenities ?? {}) as Amen;
  const tags = [am.bbQ && "BBQ", am.ac && "Máy lạnh", am.pet_friendly && "Thú cưng", am.karaoke && "Karaoke", ...(am.views ?? []).map((v) => `View ${v}`)].filter(Boolean) as string[];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/broker/properties" className="text-sm text-muted-foreground">← Homestay</Link>
        <h1 className="text-2xl font-semibold">{p.name}</h1>
        <p className="text-muted-foreground">
          {AREA_LABEL[p.area]} · {ROAD_LABEL[p.roadAccess]} · {SLOPE_LABEL[p.slopeLevel]}
          {external ? ` · Chủ: ${p.externalHostName ?? "—"} ${p.externalHostPhone ?? ""}` : ` · Chủ: ${p.host?.fullName ?? ""}`}
        </p>
      </div>

      <div>
        <Link href={`/broker/book/${id}`} className="brutal-btn inline-flex h-12 items-center bg-primary px-5 text-base font-semibold text-black">➕ Tạo booking</Link>
      </div>

      {external && (
        <Collapse title="Phòng trong căn" hint={rooms.length ? rooms.map((r) => r.name).join(", ") : "Chưa có phòng — thêm để bán phòng lẻ"} open>
          <RoomsManager propertyId={id} rooms={rooms.map((r) => ({ id: r.id, name: r.name, maxGuests: r.maxGuests, baseWeekdayNet: r.baseWeekdayNet ? Number(r.baseWeekdayNet) : null, baseWeekendNet: r.baseWeekendNet ? Number(r.baseWeekendNet) : null }))} />
        </Collapse>
      )}

      {external && <MovePropertyForm as="broker" propertyId={id} current={p.facilityId ?? ""} facilities={await ownerFacilities({ brokerId: user.id })} />}

      {external && (
        <EditExternalButton
          id={id}
          defaults={{
            name: p.name, area: p.area, address: p.address, googleMapsUrl: p.googleMapsUrl, externalHostName: p.externalHostName, externalHostPhone: p.externalHostPhone,
            baseWeekdayNet: p.baseWeekdayNet ? Number(p.baseWeekdayNet) : null, baseWeekendNet: p.baseWeekendNet ? Number(p.baseWeekendNet) : null,
            caretakerPhone: p.caretakerPhone, checkinGuide: p.checkinGuide,
          }}
        />
      )}

      {!external && p.hostId && (
        <form action={openChatAction.bind(null, p.hostId, "BROKER")}>
          <button type="submit" className="brutal-btn inline-flex h-11 items-center bg-white px-4 text-sm text-black">💬 Nhắn chủ nhà</button>
        </form>
      )}

      {(p.baseWeekdayNet || p.baseWeekendNet || tags.length > 0 || p.googleMapsUrl || p.checkinGuide || p.houseRules) && (
      <dl className="grid gap-3 rounded border border-black bg-white shadow-brutal-sm md:brutal-card p-4 text-sm sm:grid-cols-2">
        {p.baseWeekdayNet && <div><dt className="text-muted-foreground">Net CN–T5</dt><dd className="font-medium">{formatVnd(p.baseWeekdayNet)}</dd></div>}
        {p.baseWeekendNet && <div><dt className="text-muted-foreground">Net T6–T7</dt><dd className="font-medium">{formatVnd(p.baseWeekendNet)}</dd></div>}
        {tags.length > 0 && <div className="sm:col-span-2"><dt className="text-muted-foreground">Tiện ích</dt><dd>{tags.join(" · ")}</dd></div>}
        {p.googleMapsUrl && <div className="sm:col-span-2"><dt className="text-muted-foreground">Google Maps</dt><dd><a href={p.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="underline">Mở bản đồ</a></dd></div>}
        {p.checkinGuide && <div className="sm:col-span-2"><dt className="text-muted-foreground">Hướng dẫn check-in</dt><dd className="whitespace-pre-line">{p.checkinGuide}</dd></div>}
        {p.houseRules && <div className="sm:col-span-2"><dt className="text-muted-foreground">Nội quy</dt><dd className="whitespace-pre-line">{p.houseRules}</dd></div>}
      </dl>
      )}

      {external && (
        <section className="space-y-3">
          <h2 className="font-semibold">Booking của căn này</h2>
          {upcoming.length > 0 && <BookingList rows={upcoming} viewer="BROKER" showProperty={false} />}
          {bookings.length === 0 && <p className="text-sm text-muted-foreground">Chưa có booking. Bấm “Tạo booking” để ghi nhận khách đầu tiên.</p>}
          {past.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium">Đã xong / đã huỷ ({past.length})</summary>
              <div className="pt-2"><BookingList rows={past} viewer="BROKER" showProperty={false} /></div>
            </details>
          )}
        </section>
      )}

      {!external && rooms.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Phòng lẻ</h2>
          <ul className="divide-y divide-black rounded border border-black bg-white text-sm">
            {rooms.map((r) => (
              <li key={r.id} className="flex justify-between gap-2 p-3">
                <span>{r.name} · tối đa {r.maxGuests} khách</span>
                {(r.baseWeekdayNet || r.baseWeekendNet) && <span>{[r.baseWeekdayNet, r.baseWeekendNet].filter(Boolean).map((n) => formatVnd(n)).join(" / ")}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-semibold">Ảnh & video</h2>
        {external ? (
          <div className="flex flex-wrap items-end gap-3">
            <PropertyCover url={p.coverImageUrl} name={p.name} className="w-40 shrink-0" />
            <ImageUploader kind="cover" propertyId={id} label={p.coverImageUrl ? "Đổi ảnh đại diện căn" : "Tải ảnh đại diện căn"} r2Ready={r2Configured()} />
          </div>
        ) : p.coverImageUrl ? <PropertyCover url={p.coverImageUrl} name={p.name} className="w-40" /> : null}
        <GalleryManager gallery={gallery} rooms={rooms.map((r) => ({ id: r.id, name: r.name }))} canEdit={external} r2Ready={r2Configured()} coverUrl={p.coverImageUrl} initialKey={sp.album} />
      </section>

      {external && (
        <section className="space-y-3">
          <h2 className="font-semibold">Mẫu Booking Confirmation</h2>
          <VoucherStudio
            propertyId={id}
            config={parseVoucherConfig(p.voucherConfig)}
            images={media.filter((m) => m.mediaType === "IMAGE").map((m) => ({ url: m.url }))}
          propertyName={p.name} address={p.address} r2Ready={r2Configured()}
            previews={recentBookings.map((x) => ({ token: x.voucherToken, label: `${x.bookingCode} · ${x.guestName}` }))}
          />
        </section>
      )}

      {external && (
        <ActionButton action={deleteExternalPropertyAction.bind(null, id)} confirm={`Xoá "${p.name}"?`} className="bg-destructive">
          Xoá homestay này
        </ActionButton>
      )}
    </div>
  );
}
