import Link from "next/link";
import { eventText, groupFacilities, mergeEvents } from "@/lib/calendar-events";
import { requireUser } from "@/lib/session";
import { addDays, todayVn, toDateOnly } from "@/lib/format";
import { parseMonth } from "@/lib/calendar-month";
import { MonthNav } from "@/components/month-nav";
import { MonthGrid } from "@/components/month-grid";
import { Collapse } from "@/components/collapse";
import { brokerFacilityColors, calendarBlocks, calendarProperties, parseSelected, selectedParam } from "@/lib/broker-calendar";
import { PropertyCalendar } from "@/components/property-calendar";

export default async function BrokerCalendarPage({ searchParams }: { searchParams: Promise<{ p?: string; month?: string; view?: string; pick?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const all = await calendarProperties(user.id);
  if (all.length === 0) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Lịch</h1>
        <p className="text-muted-foreground">Chưa có homestay nào để hiển thị. <Link className="underline" href="/broker/properties">Thêm homestay</Link> hoặc <Link className="underline" href="/broker/discover">tìm cơ sở để cộng tác</Link>.</p>
      </div>
    );
  }
  const view = sp.view === "timeline" ? "timeline" : "grid";
  const today = todayVn();
  const { month, from, days: DAYS } = parseMonth(sp.month, today);
  const to = new Date(from.getTime() + DAYS * 86_400_000);
  const grouped = groupFacilities(all);
  const colors = await brokerFacilityColors(grouped.map((f) => f.id));
  const facilities = grouped.map((f) => ({ ...f, color: colors.get(f.id) ?? "#E5E5E0" }));
  const selected = parseSelected(sp.p, facilities);
  const shown = facilities.filter((f) => selected.includes(f.id));
  const blocks = await calendarBlocks(user.id, shown.flatMap((f) => f.units.map((u) => u.id)), from, to, new Date());
  const facilityOf = new Map(all.map((p) => [p.id, p.facilityId]));
  const events = mergeEvents(blocks.map((b) => ({ ...b, facilityId: facilityOf.get(b.propertyId)! })));
  const nameOf = (id: string) => facilities.find((f) => f.id === id)?.name ?? "";

  const pick = sp.pick && /^\d{4}-\d{2}-\d{2}$/.test(sp.pick) && sp.pick >= today ? sp.pick : null;
  const covers = (b: (typeof blocks)[number], d: string) => toDateOnly(b.checkIn) <= d && d < toDateOnly(b.checkOut);
  const freeOn = (f: (typeof facilities)[number], d: string) => f.units.some((u) => !blocks.some((b) => b.propertyId === u.id && covers(b, d)));
  // cơ sở một căn thì chọn sẵn nguyên căn
  const bookOn = (f: (typeof facilities)[number], d: string) => `/broker/book-group?facilityId=${f.id}${f.units.length === 1 ? `&propertyId=${f.units[0].id}` : ""}&checkIn=${d}&checkOut=${addDays(d, 1)}`;
  const href = (ids: string[], m = month, v = view, pk?: string) => {
    const q = new URLSearchParams({ month: m, view: v });
    if (pk) q.set("pick", pk);
    const p = selectedParam(ids, facilities);
    if (p) q.set("p", p);
    return `/broker/calendar?${q.toString()}`;
  };
  const toggle = (id: string) => (selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Lịch</h1>
        <Link href="/broker/book-group" className="inline-flex h-11 items-center brutal-btn bg-primary px-4 text-sm text-black">+ Tạo booking</Link>
      </div>

      <Collapse title={`Hiển thị ${shown.length}/${facilities.length} cơ sở`} open={shown.length === 0}>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="flex gap-3 underline">
            <Link href={href(facilities.map((f) => f.id))}>Chọn tất cả</Link>
            <Link href={href([])}>Bỏ chọn</Link>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {facilities.map((f) => {
            const on = selected.includes(f.id);
            return (
              <Link key={f.id} href={href(toggle(f.id))} aria-pressed={on} style={on ? { backgroundColor: f.color } : undefined}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border border-black px-3 text-sm text-black ${on ? "font-semibold" : "bg-white text-black/60 line-through hover:bg-muted"}`}>
                {on ? "✓" : <span aria-hidden className="size-3 rounded-full border border-black" style={{ backgroundColor: f.color }} />}{f.name}
              </Link>
            );
          })}
        </div>
      </Collapse>

      <MonthNav month={month} thisMonth={today.slice(0, 7)} href={(m) => href(selected, m)} view={view} viewHref={(v) => href(selected, month, v)} />

      {pick && shown.length > 1 && (
        <section className="space-y-2 rounded border border-black bg-white p-3 shadow-brutal-sm" aria-label="Chọn cơ sở để tạo booking">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Tạo booking từ {pick.slice(8)}/{pick.slice(5, 7)}/{pick.slice(0, 4)} — chọn cơ sở</h2>
            <Link href={href(selected)} className="text-sm underline">Đóng</Link>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {shown.map((f) => (
              <li key={f.id}><Link href={bookOn(f, pick)} style={freeOn(f, pick) ? { backgroundColor: f.color } : undefined} className="flex min-h-11 items-center justify-between gap-2 brutal-btn bg-white px-3 text-sm text-black">
                {f.name}{!freeOn(f, pick) && <span className="text-xs text-black/60">đã có booking</span>}
              </Link></li>
            ))}
          </ul>
        </section>
      )}

      {shown.length === 0
        ? <p className="rounded border border-dashed border-black p-6 text-center text-sm text-muted-foreground">Chưa chọn cơ sở nào.</p>
        : view === "grid"
        ? <MonthGrid month={month} today={today} newHref={shown.length === 1 ? (d) => bookOn(shown[0], d) : (d) => href(selected, month, view, d)} items={events.map((e, k) => {
            const busy = e.guestName === null;
            return { id: `${e.facilityId}-${k}`, label: eventText(e, null), title: eventText(e, nameOf(e.facilityId)), color: colors.get(e.facilityId), status: e.status, checkIn: e.checkIn, checkOut: e.checkOut, busy, href: busy ? undefined : `/broker/bookings/${e.bookingId}` };
          })} />
        : <PropertyCalendar from={from} days={DAYS} today={today} facilities={shown} events={events} newHref={(id, d) => bookOn(shown.find((f) => f.id === id)!, d)} />}
    </div>
  );
}
