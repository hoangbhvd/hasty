"use client";

export type FacilityOption = { id: string; name: string };

/** Danh sách ô tích chọn cơ sở. */
export function FacilityChecks({ facilities, value, onChange }: { facilities: FacilityOption[]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <div className="space-y-1">
      {facilities.map((f) => (
        <label key={f.id} className="flex min-h-11 items-center gap-2 rounded border border-black bg-white px-3 text-sm">
          <input type="checkbox" className="size-5 accent-foreground" checked={value.includes(f.id)}
            onChange={(e) => onChange(e.target.checked ? [...value, f.id] : value.filter((x) => x !== f.id))} />
          {f.name}
        </label>
      ))}
    </div>
  );
}
