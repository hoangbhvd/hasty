import Link from "next/link";
import { toDateOnly } from "@/lib/format";
import { eventText, type CalSource } from "@/lib/calendar-events";

const DAY = 86_400_000;
const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

/**
 * Lịch dạng cột: hàng = ngày (đêm), cột = cơ sở. Cơ sở có nhiều booking cùng đêm thì cột chia làn.
 * Booking nhiều đêm là 1 khối liền; ô tự cao lên để đọc đủ thông tin.
 */
export function PropertyCalendar({
  from, days, today, facilities, events,
}: { from: Date; days: number; today: string; facilities: { id: string; name: string; color: string }[]; events: CalSource[] }) {
  const cols = Array.from({ length: days }, (_, i) => new Date(from.getTime() + i * DAY));
  const idx = (d: Date) => Math.round((d.getTime() - from.getTime()) / DAY);

  const columns = facilities.map((f) => {
    const lanes: number[] = []; // lanes[k] = đêm kế tiếp còn trống của làn k
    const placed = events.filter((e) => e.facilityId === f.id)
      .map((e) => ({ e, start: Math.max(idx(e.checkIn), 0), end: Math.min(idx(e.checkOut), days) }))
      .filter((x) => x.end > x.start)
      .sort((a, b) => a.start - b.start)
      .map((x) => {
        let lane = lanes.findIndex((free) => free <= x.start);
        if (lane < 0) { lane = lanes.length; lanes.push(x.end); } else lanes[lane] = x.end;
        return { ...x, lane };
      });
    return { f, span: Math.max(lanes.length, 1), placed };
  });
  // cột 1 là ngày; mỗi cơ sở chiếm số cột bằng số làn
  const layout = columns.map((c, i) => ({ ...c, col: 2 + columns.slice(0, i).reduce((s, x) => s + x.span, 0) }));
  const total = columns.reduce((s, x) => s + x.span, 0);

  return (
    <div className="isolate overflow-x-auto rounded border border-black bg-white shadow-brutal-sm" role="region" aria-label="Lịch các cơ sở" tabIndex={0}>
      <div className="grid w-full" style={{ gridTemplateColumns: `3.5rem repeat(${total}, minmax(6.5rem, 1fr))`, gridTemplateRows: `auto repeat(${days}, minmax(2.75rem, auto))` }}>
        <div className="sticky left-0 top-0 z-30 border-b border-r border-black bg-muted p-1.5 text-xs font-bold" style={{ gridColumn: 1, gridRow: 1 }}>Ngày</div>
        {layout.map(({ f, col, span }) => (
          <div key={f.id} className="border-b border-r border-black bg-muted p-1 text-xs font-bold break-words" style={{ gridColumn: `${col} / span ${span}`, gridRow: 1, backgroundColor: f.color }}>{f.name}</div>
        ))}
        {cols.map((c, i) => {
          const s = toDateOnly(c);
          const weekend = [5, 6].includes(c.getUTCDay());
          return (
            <div key={s} className="contents">
              <div
                className={`money-num sticky left-0 z-20 flex flex-col justify-center border-b border-r border-black/60 px-1.5 text-xs leading-tight ${s === today ? "bg-primary font-bold" : weekend ? "bg-secondary/40" : "bg-white"}`}
                style={{ gridColumn: 1, gridRow: i + 2 }}
              >
                <span>{WD[c.getUTCDay()]}</span><span>{s.slice(8)}/{s.slice(5, 7)}</span>
              </div>
              {layout.map(({ f, col, span }) => (
                <div key={f.id} style={{ gridColumn: `${col} / span ${span}`, gridRow: i + 2 }} className={`border-b border-r border-black/15 ${weekend ? "bg-secondary/15" : ""}`} />
              ))}
            </div>
          );
        })}
        {layout.flatMap(({ f, col, placed }) => placed.map(({ e, start, end, lane }, k) => {
          const busy = e.guestName === null;
          const text = eventText(e, null);
          const title = eventText(e, f.name);
          const cls = `z-[1] m-px min-w-0 rounded border border-black px-1.5 py-1 text-xs font-semibold whitespace-pre-line text-black [overflow-wrap:anywhere] ${busy ? "bg-cross-locked font-medium text-black/70" : e.status === "HOLDING" ? "border-dashed" : ""}`;
          const style = { gridColumn: col + lane, gridRow: `${start + 2} / ${end + 2}`, backgroundColor: f.color };
          return busy
            ? <div key={`${f.id}-${k}`} style={style} title={title} className={cls}>🔒 {text}</div>
            : <Link key={`${f.id}-${k}`} href={`/broker/bookings/${e.bookingId}`} style={style} title={title} className={cls}>{text}</Link>;
        }))}
      </div>
    </div>
  );
}
