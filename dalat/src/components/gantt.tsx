import Link from "next/link";
import { toDateOnly } from "@/lib/format";
import { STATUS_STYLE } from "@/components/booking-list";
import { AddCell } from "@/components/add-cell";

export type GanttUnit = { id: string; name: string; rooms: { id: string; name: string }[] };
export type GanttBooking = {
  id: string; propertyId: string; status: string; bookingType: "WHOLE_UNIT" | "ROOMS" | "EXTERNAL_MANUAL";
  checkIn: Date; checkOut: Date; roomIds: string[];
  /** Chữ trong ô (tên khách, SĐT; xuống dòng bằng \n) */
  text: string;
};

const DAY = 86_400_000;
const CELL = 96;
const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

type Seg = { key: string; start: number; end: number; booking: GanttBooking | null };

/** Lịch dạng cột của một cơ sở: Nguyên căn + từng phòng của mỗi căn. Ô sọc = khoá chéo. Ô tự giãn để đọc đủ thông tin.
 *  Có `newHref` thì ô trống từ hôm nay trở đi có dấu + để tạo booking cho đúng căn / phòng đó. */
export function Gantt({ from, days, today, units, bookings, newHref }: {
  from: Date; days: number; today: string; units: GanttUnit[]; bookings: GanttBooking[];
  newHref?: (propertyId: string, roomId: string | null, date: string) => string;
}) {
  const cols = Array.from({ length: days }, (_, i) => new Date(from.getTime() + i * DAY));
  const idx = (d: Date) => Math.round((d.getTime() - from.getTime()) / DAY);
  const clip = (b: GanttBooking) => ({ start: Math.max(idx(b.checkIn), 0), end: Math.min(idx(b.checkOut), days) });
  const own = (list: GanttBooking[]): Seg[] => list.map((b) => ({ key: b.id, ...clip(b), booking: b })).filter((s) => s.end > s.start);
  /** Khoá chéo: gộp các khoảng chồng nhau, trừ chỗ đã có booking của chính hàng đó (ô không đè lên nhau). */
  const locks = (list: GanttBooking[], taken: Seg[]): Seg[] => {
    const night = Array.from({ length: days }, (_, d) => list.some((b) => clip(b).start <= d && d < clip(b).end) && !taken.some((s) => s.start <= d && d < s.end));
    const out: Seg[] = [];
    night.forEach((on, d) => {
      if (!on) return;
      const last = out[out.length - 1];
      if (last && last.end === d) last.end = d + 1; else out.push({ key: `lock-${d}`, start: d, end: d + 1, booking: null });
    });
    return out;
  };

  const rows = units.flatMap((u) => {
    const mine = bookings.filter((b) => b.propertyId === u.id);
    const whole = mine.filter((b) => b.bookingType !== "ROOMS");
    const partial = mine.filter((b) => b.bookingType === "ROOMS");
    const prefix = units.length > 1 ? `${u.name} · ` : "";
    const row = (key: string, label: string, roomId: string | null, direct: GanttBooking[], blockers: GanttBooking[]) => {
      const segs = own(direct);
      return { key, label, propertyId: u.id, roomId, segs: [...segs, ...locks(blockers, segs)] };
    };
    return [
      row(u.id, `${prefix}Nguyên căn`, null, whole, partial),
      ...u.rooms.map((r) => row(r.id, `${prefix}${r.name}`, r.id, partial.filter((b) => b.roomIds.includes(r.id)), whole)),
    ];
  });

  const cell = (s: Seg) => `z-[1] m-0.5 min-w-0 rounded border border-black px-1.5 py-1 text-xs font-semibold whitespace-pre-line text-black [overflow-wrap:anywhere] ${s.booking ? STATUS_STYLE[s.booking.status] : "bg-cross-locked text-black/70"}`;
  const seg = (s: Seg, key: string, style: React.CSSProperties) => s.booking
    ? <Link key={key} href={`/host/bookings/${s.booking.id}`} style={style} className={cell(s)}>{s.booking.text}</Link>
    : <div key={key} style={style} className={cell(s)} title="Khoá chéo">🔒</div>;

  /** Ô nền của một hàng ở đêm thứ i: đêm còn trống (từ hôm nay) thì bấm được. */
  const slot = (r: (typeof rows)[number], i: number, key: string, style: React.CSSProperties, className: string) => {
    const date = toDateOnly(cols[i]);
    return newHref && date >= today && !r.segs.some((s) => s.start <= i && i < s.end)
      ? <AddCell key={key} href={newHref(r.propertyId, r.roomId, date)} date={date} where={r.label} style={style} className={className} />
      : <div key={key} style={style} className={className} />;
  };

  return (
    <>
    {/* Mobile: ngày xếp DỌC (mỗi hàng 1 đêm), cột = Nguyên căn / từng phòng. */}
    <div className="isolate overflow-x-auto rounded border border-black bg-white shadow-brutal-sm md:hidden" role="region" aria-label="Lịch đặt phòng (dọc)" tabIndex={0}>
      <div className="grid min-w-full" style={{ gridTemplateColumns: `3.75rem repeat(${rows.length}, minmax(6.5rem, 1fr))`, gridTemplateRows: `auto repeat(${days}, minmax(2.75rem, auto))` }}>
        <div className="sticky left-0 top-0 z-30 border-b border-r border-black bg-muted p-2 text-xs font-bold" style={{ gridColumn: 1, gridRow: 1 }}>Ngày</div>
        {rows.map((r, ci) => (
          <div key={r.key} className="border-b border-r border-black bg-muted p-2 text-xs font-bold break-words last:border-r-0" style={{ gridColumn: ci + 2, gridRow: 1 }}>{r.label}</div>
        ))}
        {cols.map((c, i) => {
          const s = toDateOnly(c);
          const weekend = [5, 6].includes(c.getUTCDay());
          return (
            <div key={s} className="contents">
              <div
                className={`money-num sticky left-0 z-20 flex flex-col justify-center border-b border-r border-black/60 px-2 text-xs ${s === today ? "bg-primary font-bold" : weekend ? "bg-secondary/40" : "bg-white"}`}
                style={{ gridColumn: 1, gridRow: i + 2 }}
              >
                <span>{WD[c.getUTCDay()]}</span>
                <span>{s.slice(8)}/{s.slice(5, 7)}</span>
              </div>
              {rows.map((row, ci) => slot(row, i, row.key, { gridColumn: ci + 2, gridRow: i + 2 }, `border-b border-r border-black/15 ${ci === rows.length - 1 ? "border-r-0" : ""} ${weekend ? "bg-secondary/15" : ""}`))}
            </div>
          );
        })}
        {rows.map((row, ci) => row.segs.map((s) => seg(s, `v-${row.key}-${s.key}`, { gridColumn: ci + 2, gridRow: `${s.start + 2} / ${s.end + 2}` })))}
      </div>
    </div>

    {/* Desktop: lịch ngang */}
    <div className="isolate hidden overflow-x-auto rounded border border-black bg-white shadow-brutal-sm md:block" role="region" aria-label="Lịch đặt phòng" tabIndex={0}>
      <div className="min-w-max">
        <div className="grid border-b border-black bg-muted text-center text-xs" style={{ gridTemplateColumns: `140px repeat(${days}, ${CELL}px)` }}>
          <div className="sticky left-0 z-10 border-r border-black bg-muted p-2 text-left font-bold">Phòng</div>
          {cols.map((c) => {
            const s = toDateOnly(c);
            const weekend = [5, 6].includes(c.getUTCDay());
            return (
              <div key={s} className={`money-num py-1 ${weekend ? "bg-secondary/25" : ""} ${s === today ? "bg-primary font-bold" : ""}`}>
                <div>{WD[c.getUTCDay()]}</div>
                <div>{s.slice(8)}/{s.slice(5, 7)}</div>
              </div>
            );
          })}
        </div>

        {rows.map((row) => (
          <div key={row.key} className="grid border-b border-black last:border-b-0" style={{ gridTemplateColumns: `140px repeat(${days}, ${CELL}px)`, gridTemplateRows: "minmax(2.75rem, auto)" }}>
            <div className="sticky left-0 z-10 flex items-center border-r border-black bg-white px-2 text-sm font-semibold break-words" style={{ gridColumn: 1, gridRow: 1 }}>{row.label}</div>
            {cols.map((c, i) => slot(row, i, String(i), { gridColumn: i + 2, gridRow: 1 }, `border-r border-black/15 ${[5, 6].includes(c.getUTCDay()) ? "bg-secondary/15" : ""}`))}
            {row.segs.map((s) => seg(s, `${row.key}-${s.key}`, { gridColumn: `${s.start + 2} / ${s.end + 2}`, gridRow: 1 }))}
          </div>
        ))}
      </div>
    </div>
    </>
  );
}
