import type { House } from "@/lib/units";

/** Chọn nhiều căn nguyên và/hoặc phòng lẻ (checkbox name="unit_ids"). */
export function UnitPicker({ houses }: { houses: House[] }) {
  const box = (id: string, label: string, strong?: boolean) => (
    <label key={id} className={`flex cursor-pointer items-center gap-2 rounded-md border border-black px-2.5 py-2 text-sm has-[:checked]:bg-[#ff90e8] ${strong ? "font-semibold" : ""}`}>
      <input type="checkbox" name="unit_ids" value={id} /> {label}
    </label>
  );
  return (
    <fieldset className="space-y-2">
      <legend className="label">Chọn căn / phòng (chọn được nhiều)</legend>
      {houses.filter((h) => h.active || h.rooms.some((r) => r.active)).map((h) => (
        <div key={h.id} className="flex flex-wrap items-center gap-2">
          {h.active ? box(h.id, `Nguyên ${h.name}`, true) : <span className="text-sm font-semibold">{h.name}:</span>}
          {h.rooms.filter((r) => r.active).map((r) => box(r.id, r.name))}
        </div>
      ))}
    </fieldset>
  );
}
