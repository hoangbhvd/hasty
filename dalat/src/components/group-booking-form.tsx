"use client";

import { useState } from "react";
import { useSafeForm } from "@/lib/use-safe-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Textarea } from "@/components/form-fields";
import { formatVnd } from "@/lib/format";
import { createGroupBookingAction } from "@/app/(app)/bookings/actions";

type Unit = { free: boolean; net: number | null };
export type GroupProperty = {
  id: string; name: string; instant: boolean; external: boolean;
  whole: Unit | null;
  rooms: (Unit & { id: string; name: string; maxGuests: number })[];
};
type Pick = { whole: boolean; rooms: string[] };

export function GroupBookingForm({ as, properties, checkIn, checkOut }: { as: "HOST" | "BROKER"; properties: GroupProperty[]; checkIn: string; checkOut: string }) {
  const { state, pending, disabled, ref, onSubmit } = useSafeForm(createGroupBookingAction);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [nets, setNets] = useState<Record<string, string>>({});

  const chosen = properties.flatMap((p) => {
    const k = picks[p.id];
    if (!k || (!k.whole && k.rooms.length === 0)) return [];
    const units: (Unit | null)[] = k.whole ? [p.whole] : p.rooms.filter((r) => k.rooms.includes(r.id));
    const net = units.every((u) => u && u.net !== null) ? units.reduce((s, u) => s + u!.net!, 0) : null;
    const price = prices[p.id] ?? (net === null ? "" : String(net));
    const hostNet = nets[p.id] ?? (net === null ? "" : String(net));
    return [{ p, k, net, price, hostNet }];
  });
  const total = chosen.reduce((s, c) => s + (Number(c.price) || 0), 0);
  const items = chosen.map((c) => ({
    propertyId: c.p.id, bookingType: c.k.whole ? "WHOLE_UNIT" : "ROOMS", roomIds: c.k.whole ? [] : c.k.rooms,
    ...(c.price === "" ? {} : { guestTotalPrice: Math.round(Number(c.price)) }),
    ...(c.p.external && c.hostNet !== "" ? { hostNetPrice: Math.round(Number(c.hostNet)) } : {}),
  }));
  const canInstant = as === "HOST" || chosen.every((c) => c.p.instant);
  const canHold = as === "BROKER" && !properties.some((p) => p.external); // homestay ngoài không giữ phòng 30 phút

  // Trong một căn: chọn nguyên căn thì bỏ các phòng lẻ và ngược lại
  function toggle(pid: string, room: string | null) {
    setPrices((x) => { const n = { ...x }; delete n[pid]; return n; });
    setNets((x) => { const n = { ...x }; delete n[pid]; return n; });
    setPicks((x) => {
      const k = x[pid] ?? { whole: false, rooms: [] };
      const next = room === null
        ? { whole: !k.whole, rooms: [] }
        : { whole: false, rooms: k.rooms.includes(room) ? k.rooms.filter((r) => r !== room) : [...k.rooms, room] };
      return { ...x, [pid]: next };
    });
  }

  const box = (key: string, label: string, u: Unit, checked: boolean, onChange: () => void) => (
    <label key={key} className={`flex min-h-11 items-center gap-2 rounded border border-black px-3 py-2 text-sm ${checked ? "bg-primary" : "bg-white"} ${u.free ? "cursor-pointer" : "opacity-50"}`}>
      <input type="checkbox" className="size-5 accent-foreground" checked={checked} disabled={!u.free} onChange={onChange} />
      <span>{label}{u.free ? (u.net !== null ? ` · Net ${formatVnd(u.net)}` : "") : " · đã kín"}</span>
    </label>
  );

  return (
    <form ref={ref} onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="as" value={as} />
      <input type="hidden" name="checkIn" value={checkIn} />
      <input type="hidden" name="checkOut" value={checkOut} />
      <input type="hidden" name="items" value={JSON.stringify(items)} />

      {properties.map((p) => (
        <section key={p.id} className="space-y-2 rounded border border-black bg-white p-4">
          <h2 className="font-semibold">{p.name}</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {p.whole && box("whole", "Nguyên căn", p.whole, !!picks[p.id]?.whole, () => toggle(p.id, null))}
            {p.rooms.map((r) => box(r.id, `${r.name} · ${r.maxGuests} khách`, r, !!picks[p.id]?.rooms.includes(r.id), () => toggle(p.id, r.id)))}
          </div>
        </section>
      ))}

      {chosen.length === 0 ? <p className="text-sm text-muted-foreground">Tích nguyên căn hoặc phòng lẻ ở một hay nhiều căn.</p> : (
        <div className="space-y-3 rounded border-2 border-black bg-white p-4">
          {chosen.map((c) => (
            <div key={c.p.id} className="space-y-3">
            <Field htmlFor={`price-${c.p.id}`}
              label={`${c.p.name} (${c.k.whole ? "nguyên căn" : `${c.k.rooms.length} phòng`}) — ${as === "HOST" ? "tiền khách trả" : "giá bán cho khách"} (đ)`}
              hint={c.net !== null ? `Giá Net: ${formatVnd(c.net)}` : undefined}>
              <Input id={`price-${c.p.id}`} type="number" min="0" inputMode="numeric" className="h-11 text-base" required={as === "HOST" || c.net === null}
                value={c.price} onChange={(e) => setPrices((x) => ({ ...x, [c.p.id]: e.target.value }))} />
            </Field>
            {c.p.external && (
              <Field htmlFor={`net-${c.p.id}`} label={`${c.p.name} — giá chủ thu về (Net, đ)`}>
                <Input id={`net-${c.p.id}`} type="number" min="0" inputMode="numeric" className="h-11 text-base" required value={c.hostNet} onChange={(e) => setNets((x) => ({ ...x, [c.p.id]: e.target.value }))} />
              </Field>
            )}
            </div>
          ))}
          <p className="money-num">Tổng cả đơn: <strong>{formatVnd(total)}</strong></p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tên khách" htmlFor="guestName"><Input id="guestName" name="guestName" className="h-11 text-base" required /></Field>
        <Field label="SĐT khách" htmlFor="guestPhone"><Input id="guestPhone" name="guestPhone" type="tel" inputMode="tel" className="h-11 text-base" /></Field>
        <Field label="Người lớn (cả đoàn)" htmlFor="guestCount"><Input id="guestCount" name="guestCount" type="number" min="1" defaultValue={2} className="h-11 text-base" required /></Field>
        <Field label="Trẻ em" htmlFor="childCount"><Input id="childCount" name="childCount" type="number" min="0" defaultValue={0} className="h-11 text-base" /></Field>
      </div>
      <Field label="Ghi chú" htmlFor="guestNote"><Textarea id="guestNote" name="guestNote" className="min-h-20" /></Field>

      {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        {canInstant && (
          <Button type="submit" name="mode" value="CONFIRM" size="lg" className="h-12 flex-1" disabled={disabled || chosen.length === 0}>
            {pending ? "Đang xử lý…" : "Tạo booking"}
          </Button>
        )}
        {canHold && (
          <Button type="submit" name="mode" value="HOLD" variant={canInstant ? "outline" : "default"} size="lg" className="h-12 flex-1" disabled={disabled || chosen.length === 0}>
            Giữ phòng 30 phút
          </Button>
        )}
      </div>
    </form>
  );
}
