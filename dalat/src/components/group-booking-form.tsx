"use client";

import { useState } from "react";
import { useSafeForm } from "@/lib/use-safe-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Textarea } from "@/components/form-fields";
import { NightlyFieldset, nightsOf, useNightlyPrices } from "@/components/nightly-price-fields";
import { formatVnd } from "@/lib/format";
import { splitNightly, splitTotal } from "@/lib/split";
import { createGroupBookingAction } from "@/app/(app)/bookings/actions";

/** net: tổng Net cả kỳ; nightly: Net từng đêm (null khi chưa cấu hình giá) */
type Unit = { free: boolean; net: number | null; nightly: number[] | null };
export type GroupProperty = {
  id: string; name: string; instant: boolean; external: boolean;
  whole: Unit | null;
  rooms: (Unit & { id: string; name: string; maxGuests: number })[];
};
export type Pick = { whole: boolean; rooms: string[] };
type Chosen = { p: GroupProperty; k: Pick; units: Unit[]; net: number | null };

function chosenOf(properties: GroupProperty[], picks: Record<string, Pick>): Chosen[] {
  return properties.flatMap((p) => {
    const k = picks[p.id];
    if (!k || (!k.whole && k.rooms.length === 0)) return [];
    const units: Unit[] = k.whole ? (p.whole ? [p.whole] : []) : p.rooms.filter((r) => k.rooms.includes(r.id));
    const net = units.length && units.every((u) => u.net !== null) ? units.reduce((s, u) => s + u.net!, 0) : null;
    return [{ p, k, units, net }];
  });
}
const sumNet = (list: Chosen[]) => (list.length && list.every((c) => c.net !== null) ? list.reduce((s, c) => s + c.net!, 0) : null);

type Common = {
  as: "HOST" | "BROKER"; properties: GroupProperty[]; checkIn: string; checkOut: string;
  defaultTimes: { checkin_time: string; checkout_time: string };
  /** đi từ lịch trống: chỉ hiện nút giữ phòng hoặc nút đặt ngay */
  intent?: string;
};

/** Một booking cho cả cơ sở: tích các căn nguyên / phòng lẻ, nhập MỘT bộ thông tin khách và MỘT tổng giá. */
export function GroupBookingForm({ initial = {}, ...c }: Common & { initial?: Record<string, Pick> }) {
  const [picks, setPicks] = useState<Record<string, Pick>>(initial);
  const chosen = chosenOf(c.properties, picks);

  // Trong một căn: chọn nguyên căn thì bỏ các phòng lẻ và ngược lại
  function toggle(pid: string, room: string | null) {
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
      <span>{label}{u.free ? (u.net !== null ? ` · ${formatVnd(u.net)}` : "") : " · đã kín"}</span>
    </label>
  );

  return (
    <div className="space-y-4">
      <fieldset className="space-y-3">
        <legend className="mb-1 font-semibold">Chọn căn / phòng (được chọn nhiều)</legend>
        {c.properties.map((p) => (
          <section key={p.id} className="space-y-2 rounded border border-black bg-white p-3">
            {c.properties.length > 1 && <h2 className="font-semibold">{p.name}</h2>}
            <div className="grid gap-2 sm:grid-cols-2">
              {p.whole && box("whole", "Nguyên căn", p.whole, !!picks[p.id]?.whole, () => toggle(p.id, null))}
              {p.rooms.map((r) => box(r.id, `${r.name} · ${r.maxGuests} khách`, r, !!picks[p.id]?.rooms.includes(r.id), () => toggle(p.id, r.id)))}
            </div>
          </section>
        ))}
      </fieldset>
      {chosen.length === 0
        ? <p className="text-sm text-muted-foreground">Tích nguyên căn hoặc phòng ở một hay nhiều căn.</p>
        // đổi lựa chọn thì tính lại giá gợi ý
        : <Details key={chosen.map((x) => `${x.p.id}:${x.k.whole}:${x.k.rooms.join(",")}`).join("|")} {...c} chosen={chosen} />}
    </div>
  );
}

function Details({ as, checkIn, checkOut, defaultTimes, intent, chosen, properties }: Common & { chosen: Chosen[] }) {
  const { state, pending, disabled, ref, onSubmit } = useSafeForm(createGroupBookingAction);
  const net = sumNet(chosen);
  const external = chosen.some((c) => c.p.external); // cơ sở ngoài app: cả cơ sở cùng loại
  const nights = nightsOf(checkIn, checkOut);
  const netNightly = net !== null && chosen.every((c) => c.units.every((u) => u.nightly?.length === nights))
    ? Array.from({ length: nights }, (_, d) => chosen.reduce((s, c) => s + c.units.reduce((t, u) => t + u.nightly![d], 0), 0))
    : null;
  const price = useNightlyPrices(checkIn, checkOut, netNightly ?? []);
  const [hostNet, setHostNet] = useState(net === null ? "" : String(net));
  const [deposit, setDeposit] = useState("");
  const nets = chosen.map((c) => c.net);
  const total = price.total === "" ? null : Math.round(Number(price.total));
  const due = total ?? net; // CTV bỏ trống giá bán thì lấy giá Net
  const guest = total === null ? null : splitTotal(total, nets);
  const nightly = guest && price.csv ? splitNightly(price.csv.split(",").map(Number), guest) : null;
  const hostNets = external && hostNet !== "" ? splitTotal(Math.round(Number(hostNet)), nets) : null;
  const items = chosen.map((c, i) => ({
    propertyId: c.p.id, bookingType: c.k.whole ? "WHOLE_UNIT" : "ROOMS", roomIds: c.k.whole ? [] : c.k.rooms,
    ...(guest ? { guestTotalPrice: guest[i] } : {}), ...(nightly ? { nightlyPrices: nightly[i] } : {}), ...(hostNets ? { hostNetPrice: hostNets[i] } : {}),
  }));

  const canInstant = (as === "HOST" || chosen.every((c) => c.p.instant)) && intent !== "hold";
  const canHold = as === "BROKER" && !external && intent !== "instant"; // homestay ngoài không giữ phòng 30 phút
  const blocked = as === "BROKER" && !external && net === null;

  return (
    <form ref={ref} onSubmit={onSubmit} className="space-y-4 rounded border-2 border-black bg-white p-4">
      <input type="hidden" name="as" value={as} />
      <input type="hidden" name="checkIn" value={checkIn} />
      <input type="hidden" name="checkOut" value={checkOut} />
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <p className="text-sm"><b>Đã chọn:</b> {chosen.map((c) => {
        const what = c.k.whole ? "nguyên căn" : c.p.rooms.filter((r) => c.k.rooms.includes(r.id)).map((r) => r.name).join(", ");
        return properties.length > 1 ? `${c.p.name} (${what})` : what;
      }).join(" + ")}</p>
      {net !== null && <p className="money-num text-sm">Giá Net: <strong>{formatVnd(net)}</strong> ({nights} đêm)</p>}
      {blocked && <p className="text-sm text-amber-700">Chủ nhà chưa đặt giá cho lựa chọn này. Liên hệ chủ nhà.</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tên khách" htmlFor="guestName"><Input id="guestName" name="guestName" className="h-11 text-base" required /></Field>
        <Field label="SĐT khách" htmlFor="guestPhone"><Input id="guestPhone" name="guestPhone" type="tel" inputMode="tel" className="h-11 text-base" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Người lớn" htmlFor="guestCount"><Input id="guestCount" name="guestCount" type="number" min="1" defaultValue={2} className="h-11 text-base" required /></Field>
          <Field label="Trẻ em" htmlFor="childCount"><Input id="childCount" name="childCount" type="number" min="0" defaultValue={0} className="h-11 text-base" /></Field>
        </div>
        <Field label={as === "HOST" ? "Tổng tiền khách (đ)" : "Giá bán cho khách (đ)"} htmlFor="total" hint={as === "BROKER" ? "Chênh lệch so với giá Net là hoa hồng của bạn" : undefined}>
          <Input id="total" type="number" min="0" step="1" inputMode="numeric" value={price.total} onChange={(e) => price.setTotal(e.target.value)} className="h-11 text-base" required={as === "HOST" || external || net === null} />
        </Field>
        <Field label={`Tiền cọc cho ${as === "HOST" ? "chủ nhà" : "CTV"} (đ)`} htmlFor="deposit"
          hint={deposit && due !== null ? `Còn lại: ${formatVnd(Math.max(due - Number(deposit), 0))}` : "Khách đã cọc cho bạn; chưa cọc thì để trống"}>
          <Input id="deposit" name="deposit" type="number" min="0" max={due ?? undefined} step="1" inputMode="numeric" value={deposit} onChange={(e) => setDeposit(e.target.value)} className="h-11 text-base" />
        </Field>
        {external && (
          <Field label="Giá chủ thu về - Net (đ)" htmlFor="netTotal"><Input id="netTotal" type="number" min="0" step="1" inputMode="numeric" value={hostNet} onChange={(e) => setHostNet(e.target.value)} className="h-11 text-base" required /></Field>
        )}
        <Field label="Giờ nhận phòng" htmlFor="checkInTime"><Input id="checkInTime" name="checkInTime" type="time" defaultValue={defaultTimes.checkin_time} className="h-11 text-base" required /></Field>
        <Field label="Giờ trả phòng" htmlFor="checkOutTime"><Input id="checkOutTime" name="checkOutTime" type="time" defaultValue={defaultTimes.checkout_time} className="h-11 text-base" required /></Field>
      </div>
      <NightlyFieldset checkIn={checkIn} p={price} />
      <Field label="Ghi chú" htmlFor="guestNote"><Textarea id="guestNote" name="guestNote" className="min-h-20" /></Field>

      {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        {canInstant && (
          <Button type="submit" name="mode" value="CONFIRM" size="lg" className="h-12 flex-1" disabled={disabled || blocked}>
            {pending ? "Đang xử lý…" : canHold ? "Đặt ngay" : "Tạo booking"}
          </Button>
        )}
        {canHold && (
          <Button type="submit" name="mode" value="HOLD" variant={canInstant ? "outline" : "default"} size="lg" className="h-12 flex-1" disabled={disabled || blocked}>
            Giữ phòng 30 phút
          </Button>
        )}
      </div>
    </form>
  );
}
