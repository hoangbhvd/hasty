import Link from "next/link";
import { shiftMonth } from "@/lib/calendar-month";

/** Chuyển tháng cho lịch (tháng trước / tháng này / tháng sau) và chọn kiểu hiển thị. */
export function MonthNav({ month, thisMonth, href, view, viewHref }: {
  month: string; thisMonth: string; href: (m: string) => string;
  view: "grid" | "timeline"; viewHref: (v: "grid" | "timeline") => string;
}) {
  const [y, m] = month.split("-");
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Link href={href(shiftMonth(month, -1))} className="h-10 brutal-btn bg-white px-3 leading-10 text-black">← Tháng trước</Link>
      <Link href={href(thisMonth)} className="h-10 brutal-btn bg-white px-3 leading-10 text-black">Tháng này</Link>
      <Link href={href(shiftMonth(month, 1))} className="h-10 brutal-btn bg-white px-3 leading-10 text-black">Tháng sau →</Link>
      <span className="font-semibold">Tháng {m}/{y}</span>
      <span className="ml-auto flex gap-1" role="tablist" aria-label="Kiểu hiển thị">
        {([["grid", "Lịch tháng"], ["timeline", "Dạng cột"]] as const).map(([k, label]) => (
          <Link key={k} href={viewHref(k)} role="tab" aria-selected={view === k} className={`h-10 rounded-full border border-black px-3 leading-10 text-black ${view === k ? "bg-primary font-semibold" : "bg-white hover:bg-muted"}`}>{label}</Link>
        ))}
      </span>
    </div>
  );
}
