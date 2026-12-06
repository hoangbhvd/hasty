import Link from "next/link";
import { Collapse } from "@/components/collapse";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { calendarWhere } from "@/lib/availability";
import { addDays, todayVn } from "@/lib/format";
import { isSolo } from "@/lib/rental-label";
import { eventText, groupFacilities, mergeEvents, unitText } from "@/lib/calendar-events";
import { parseMonth } from "@/lib/calendar-month";
import { MonthNav } from "@/components/month-nav";
import { MonthGrid } from "@/components/month-grid";
import { Gantt, type GanttBooking } from "@/components/gantt";
import { BookingList, bookingInclude, toRow } from "@/components/booking-list";

export default async function HostCalendarPage({ searchParams }: { searchParams: Promise<{ facility?: string; property?: string; month?: string; view?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const properties = await prisma.property.findMany({
    where: { sourceType: "HOST_MANAGED", hostId: user.id },
    orderBy: { name: "asc" },
    include: { rooms: { orderBy: { name: "asc" } }, facility: { select: { id: true, name: true, _count: { select: { properties: true } } } } },
  });
  if (properties.length === 0) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Lịch</h1>
        <p className="text-muted-foreground">Bạn chưa có căn nào. <Link className="underline" href="/host/properties/new">Thêm căn</Link> để xem lịch.</p>
      </div>
    );
  }
  const units = properties.map((p) => ({ id: p.id, unitName: p.name, facilityId: p.facility?.id ?? p.id, facilityName: p.facility?.name ?? p.name, solo: !p.facility || isSolo(p.facility) }));
  const facilities = groupFacilities(units);
  const wanted = sp.facility ?? units.find((u) => u.id === sp.property)?.facilityId;
  const facility = facilities.find((f) => f.id === wanted) ?? facilities[0];
  const view = sp.view === "timeline" ? "timeline" : "grid";
  const today = todayVn();
  const { month, from, days: DAYS } = parseMonth(sp.month, today);
  const to = new Date(from.getTime() + DAYS * 86_400_000);

  const unitOf = new Map(facility.units.map((u) => [u.id, u]));
  const occ = await prisma.booking.findMany({
    where: { propertyId: { in: [...unitOf.keys()] }, ...calendarWhere(from, to, new Date()) },
    orderBy: { checkIn: "asc" },
    include: bookingInclude,
  });
  const sources = occ.map((b) => ({
    bookingId: b.id, groupId: b.groupId, facilityId: facility.id, checkIn: b.checkIn, checkOut: b.checkOut, status: b.status,
    guestName: b.guestName, guestPhone: b.guestPhone, what: unitText({ ...b, roomNames: b.rooms.map((r) => r.room.name) }, unitOf.get(b.propertyId)!),
  }));
  const gantt: GanttBooking[] = occ.map((b, i) => ({
    id: b.id, propertyId: b.propertyId, status: b.status, bookingType: b.bookingType,
    checkIn: b.checkIn, checkOut: b.checkOut, roomIds: b.rooms.map((r) => r.roomId), text: eventText(sources[i], null),
  }));

  const pendingLinks = await prisma.hostBrokerLink.count({ where: { hostId: user.id, status: "PENDING" } });

  const nav = (m: string, f = facility.id, v = view) => `/host/calendar?facility=${f}&month=${m}&view=${v}`;
  const only = facility.units.length === 1 ? `&propertyId=${facility.units[0].id}` : ""; // một căn thì chọn sẵn
  const create = `/host/bookings/new?facilityId=${facility.id}${only}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Lịch</h1>
        <Link href={create} className="inline-flex h-11 items-center brutal-btn bg-primary px-4 text-sm text-black">
          + Tạo booking
        </Link>
      </div>

      {pendingLinks > 0 && (
        <Link href="/host/partners" className="brutal-btn flex min-h-12 items-center justify-between gap-2 bg-secondary px-3 text-sm font-semibold text-black">
          <span>🤝 {pendingLinks} cộng tác viên đang chờ bạn duyệt</span><span className="underline">Xem</span>
        </Link>
      )}

      {/* thu gọn như bên CTV; key theo cơ sở để chọn xong là tự đóng */}
      <Collapse key={facility.id} title={`Cơ sở: ${facility.name}`}>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Chọn cơ sở">
          {facilities.map((f) => (
            <Link key={f.id} href={nav(month, f.id)} role="tab" aria-selected={f.id === facility.id}
              className={`min-h-10 rounded-full border border-black px-4 text-sm leading-10 text-black ${f.id === facility.id ? "bg-primary font-semibold" : "bg-white hover:bg-muted"}`}>
              {f.id === facility.id ? "✓ " : ""}{f.name}
            </Link>
          ))}
        </div>
      </Collapse>

      <MonthNav month={month} thisMonth={today.slice(0, 7)} href={(m) => nav(m)} view={view} viewHref={(v) => nav(month, facility.id, v)} />

      {view === "grid"
        ? <MonthGrid month={month} today={today} newHref={(d) => `${create}&checkIn=${d}&checkOut=${addDays(d, 1)}`} items={mergeEvents(sources).map((e) => {
            return { id: e.bookingId!, label: eventText(e, null), title: eventText(e, facility.name), status: e.status, checkIn: e.checkIn, checkOut: e.checkOut, href: `/host/bookings/${e.bookingId}` };
          })} />
        : <Gantt from={from} days={DAYS} today={today} bookings={gantt}
            newHref={(propertyId, roomId, d) => `/host/bookings/new?facilityId=${facility.id}&propertyId=${propertyId}${roomId ? `&type=ROOMS&rooms=${roomId}` : ""}&checkIn=${d}&checkOut=${addDays(d, 1)}`}
            units={properties.filter((p) => unitOf.has(p.id)).map((p) => ({ id: p.id, name: p.name, rooms: p.allowIndividualRooms ? p.rooms.map((r) => ({ id: r.id, name: r.name })) : [] }))} />}

      <section className="space-y-2">
        <h2 className="font-semibold">Booking trong tháng</h2>
        <BookingList rows={occ.map(toRow)} viewer="HOST" showProperty={facility.units.length > 1} />
      </section>
    </div>
  );
}
