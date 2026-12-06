import Link from "next/link";
import { Collapse } from "@/components/collapse";

/** Chọn nhiều cơ sở hiển thị trên lịch (thu gọn, bấm mới mở); mỗi cơ sở một màu. */
export function FacilityFilter({ facilities, selected, href }: {
  facilities: { id: string; name: string; color: string }[]; selected: string[]; href: (ids: string[]) => string;
}) {
  const shown = facilities.filter((f) => selected.includes(f.id)).length;
  const toggle = (id: string) => (selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <Collapse title={`Hiển thị ${shown}/${facilities.length} cơ sở`} open={shown === 0}>
      <div className="flex gap-3 text-sm underline">
        <Link href={href(facilities.map((f) => f.id))}>Chọn tất cả</Link>
        <Link href={href([])}>Bỏ chọn</Link>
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
  );
}
