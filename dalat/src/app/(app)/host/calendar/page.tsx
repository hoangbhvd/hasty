import Link from "next/link";
import { Collapse } from "@/components/collapse";
import { prisma } from "@/lib/db";
import { countPending } from "@/lib/links";
import { requireUser } from "@/lib/session";
import { calendarWhere } from "@/lib/availability";
import { addDays, todayVn } from "@/lib/format";
import { isSolo } from "@/lib/rental-label";
import { eventText, groupFacilities, mergeEvents, unitText } from "@/lib/calendar-events";
import { parseMonth } from "@/lib/calendar-month";
import { MonthNav } from "@/components/month-nav";
import { MonthGrid } from "@/components/month-grid";
import { PropertyCalendar } from "@/components/property-calendar";
import { FacilityFilter } from "@/components/facility-filter";
import { colorsOfFacilities, parseSelected, selectedParam } from "@/lib/broker-calendar";
import { BookingList, bookingInclude, toRow } from "@/components/booking-list";

export default async function HostCalendarPage({ searchParams }: { searchParams: Promise<{ facility?: string; property?: string; month?: string; view?: string; p?: string }> }) {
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

  // Lịch tháng xem một cơ sở; dạng cột xem nhiều cơ sở cạnh nhau như bên CTV
  const colors = await colorsOfFacilities(facilities.map((f) => f.id));
  const colored = facilities.map((f) => ({ ...f, color: colors.get(f.id) ?? "#E5E5E0" }));
  const selected = parseSelected(sp.p, colored);
  const shown = view === "timeline" ? colored.filter((f) => selected.includes(f.id)) : colored.filter((f) => f.id === facility.id);

  const unitOf = new Map(shown.flatMap((f) => f.units.map((u) => [u.id, u] as const)));
  const occ = unitOf.size === 0 ? [] : await prisma.booking.findMany({
    where: { propertyId: { in: [...unitOf.keys()] }, ...calendarWhere(from, to, new Date()) },
    orderBy: { checkIn: "asc" },
    include: bookingInclude,
  });
  const events = mergeEvents(occ.map((b) => ({
    bookingId: b.id, groupId: b.groupId, facilityId: unitOf.get(b.propertyId)!.facilityId, checkIn: b.checkIn, checkOut: b.checkOut, status: b.status,
    guestName: b.guestName, guestPhone: b.guestPhone, what: unitText({ ...b, roomNames: b.rooms.map((r) => r.room.name) }, unitOf.get(b.propertyId)!),
  })));

  const pendingLinks = await countPending(user.id);

  const nav = (m: string, f = facility.id, v = view, ids = selected) => {
    const q = new URLSearchParams({ facility: f, month: m, view: v });
    const p = selectedParam(ids, colored);
    if (p) q.set("p", p);
    return `/host/calendar?${q.toString()}`;
  };
  // cơ sở một căn thì chọn sẵn nguyên căn
  const createFor = (f: (typeof colored)[number]) => `/host/bookings/new?facilityId=${f.id}${f.units.length === 1 ? `&propertyId=${f.units[0].id}` : ""}`;
  const onDate = (f: (typeof colored)[number], d: string) => `${createFor(f)}&checkIn=${d}&checkOut=${addDays(d, 1)}`;
  const current = colored.find((f) => f.id === facility.id)!;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Lịch</h1>
        <Link href={view === "grid" ? createFor(current) : shown.length === 1 ? createFor(shown[0]) : "/host/bookings/new"} className="inline-flex h-11 items-center brutal-btn bg-primary px-4 text-sm text-black">
          + Tạo booking
        </Link>
      </div>

      {pendingLinks > 0 && (
        <Link href="/host/partners" className="brutal-btn flex min-h-12 items-center justify-between gap-2 bg-secondary px-3 text-sm font-semibold text-black">
          <span>🤝 {pendingLinks} yêu cầu cộng tác đang chờ bạn duyệt</span><span className="underline">Xem</span>
        </Link>
      )}

      {view === "timeline"
        ? <FacilityFilter facilities={colored} selected={selected} href={(ids) => nav(month, facility.id, view, ids)} />
        : (
          /* thu gọn như bên CTV; key theo cơ sở để chọn xong là tự đóng */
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
        )}

      <MonthNav month={month} thisMonth={today.slice(0, 7)} href={(m) => nav(m)} view={view} viewHref={(v) => nav(month, facility.id, v)} />

      {shown.length === 0
        ? <p className="rounded border border-dashed border-black p-6 text-center text-sm text-muted-foreground">Chưa chọn cơ sở nào.</p>
        : view === "grid"
        ? <MonthGrid month={month} today={today} newHref={(d) => onDate(current, d)} items={events.map((e) => {
            return { id: e.bookingId!, label: eventText(e, null), title: eventText(e, facility.name), status: e.status, checkIn: e.checkIn, checkOut: e.checkOut, href: `/host/bookings/${e.bookingId}` };
          })} />
        : <PropertyCalendar from={from} days={DAYS} today={today} facilities={shown} events={events}
            bookingHref={(id) => `/host/bookings/${id}`} newHref={(id, d) => onDate(shown.find((f) => f.id === id)!, d)} />}

      <section className="space-y-2">
        <h2 className="font-semibold">Booking trong tháng</h2>
        <BookingList rows={occ.map(toRow)} viewer="HOST" showProperty={unitOf.size > 1} />
      </section>
    </div>
  );
}
