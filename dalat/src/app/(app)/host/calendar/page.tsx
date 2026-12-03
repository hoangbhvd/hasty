import Link from "next/link";
import { Collapse } from "@/components/collapse";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { calendarWhere } from "@/lib/availability";
import { addDays, todayVn } from "@/lib/format";
import { roomLabel } from "@/lib/room-label";
import { placeName } from "@/lib/rental-label";
import { parseMonth } from "@/lib/calendar-month";
import { MonthNav } from "@/components/month-nav";
import { MonthGrid } from "@/components/month-grid";
import { Gantt, type GanttBooking } from "@/components/gantt";
import { BookingList, bookingInclude, toRow } from "@/components/booking-list";

export default async function HostCalendarPage({ searchParams }: { searchParams: Promise<{ property?: string; month?: string; view?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const properties = await prisma.property.findMany({
    where: { sourceType: "HOST_MANAGED", hostId: user.id },
    orderBy: { name: "asc" },
    include: { rooms: { orderBy: { name: "asc" } }, facility: { select: { name: true, _count: { select: { properties: true } } } } },
  });
  if (properties.length === 0) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Lịch</h1>
        <p className="text-muted-foreground">Bạn chưa có căn nào. <Link className="underline" href="/host/properties/new">Thêm căn</Link> để xem lịch.</p>
      </div>
    );
  }
  const property = properties.find((p) => p.id === sp.property) ?? properties[0];
  const view = sp.view === "timeline" ? "timeline" : "grid";
  const today = todayVn();
  const { month, from, days: DAYS } = parseMonth(sp.month, today);
  const to = new Date(from.getTime() + DAYS * 86_400_000);

  const now = new Date();
  const [occ, others] = await Promise.all([
    prisma.booking.findMany({
      where: { propertyId: property.id, ...calendarWhere(from, to, now) },
      orderBy: { checkIn: "asc" },
      include: bookingInclude,
    }),
    prisma.booking.count({ where: { propertyId: property.id, status: "CANCELLED", checkOut: { gt: from }, checkIn: { lt: to } } }),
  ]);
  const gantt: GanttBooking[] = occ.map((b) => ({
    id: b.id, guestName: b.guestName, status: b.status, bookingType: b.bookingType,
    checkIn: b.checkIn, checkOut: b.checkOut, roomIds: b.rooms.map((r) => r.roomId), brokerName: b.broker?.fullName ?? null,
  }));

  const nav = (m: string, p = property.id, v = view) => `/host/calendar?property=${p}&month=${m}&view=${v}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Lịch</h1>
        <Link href={`/host/bookings/new?propertyId=${property.id}`} className="inline-flex h-11 items-center brutal-btn bg-primary px-4 text-sm text-black">
          + Tạo booking
        </Link>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Chọn căn">
        {properties.map((p) => (
          <Link key={p.id} href={nav(month, p.id)} role="tab" aria-selected={p.id === property.id}
            className={`h-10 rounded-full border border-black px-4 text-sm leading-10 text-black ${p.id === property.id ? "bg-primary font-semibold" : "bg-white hover:bg-muted"}`}>
            {placeName(p)}
          </Link>
        ))}
      </div>

      <MonthNav month={month} thisMonth={today.slice(0, 7)} action="/host/calendar" hidden={{ property: property.id, view }} href={(m) => nav(m)} view={view} viewHref={(v) => nav(month, property.id, v)} />

      {view === "grid"
        ? <MonthGrid month={month} today={today} newHref={(d) => `/host/bookings/new?propertyId=${property.id}&checkIn=${d}&checkOut=${addDays(d, 1)}`} items={occ.map((b) => ({ id: b.id, label: `${roomLabel(b)}: ${b.guestName}`, status: b.status, checkIn: b.checkIn, checkOut: b.checkOut, href: `/host/bookings/${b.id}`, title: `${roomLabel(b)} · ${b.guestName}${b.broker?.fullName ? ` · CTV ${b.broker.fullName}` : ""}` }))} />
        : <Gantt from={from} days={DAYS} today={today} rooms={property.allowIndividualRooms ? property.rooms.map((r) => ({ id: r.id, name: r.name })) : []} bookings={gantt} />}
      <p className="text-sm text-muted-foreground">Bấm ngày trống để tạo booking, bấm tên khách để mở phiếu xác nhận.</p>
      <Collapse title="Chú thích lịch">
        <p className="text-xs text-muted-foreground">Ô sọc 🔒 là lịch bị khoá chéo do booking nguyên căn / phòng lẻ. Cột cam là đêm T6–T7. {others > 0 && `Có ${others} booking đã huỷ trong tháng này (ẩn). Ô xám là booking đã trả phòng.`}</p>
      </Collapse>

      <section className="space-y-2">
        <h2 className="font-semibold">Booking trong tháng</h2>
        <BookingList rows={occ.map(toRow)} viewer="HOST" showProperty={false} />
      </section>
    </div>
  );
}
