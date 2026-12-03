"use client";
import { useState } from "react";
import { createQuoteAction } from "@/lib/actions";
import { vnd } from "@/lib/format";

export type Offer = {
  id: string; name: string; capacity: number; minNights: number; description: string | null;
  priceText: string; seasonText: string[]; net: number | null; floor: number; free: boolean;
};
export type HouseOffer = { id: string; name: string; whole: Offer | null; rooms: Offer[] };
type Dates = { a: string; b: string; n: number } | null;

/** Broker chọn nhiều căn/phòng còn trống rồi tạo một báo giá chung. */
export function QuotePicker({ propertyId, dates, houses, picked }: { propertyId: string; dates: Dates; houses: HouseOffer[]; picked?: string }) {
  const all = houses.flatMap((h) => [...(h.whole ? [h.whole] : []), ...h.rooms]);
  const ok = (o: Offer) => !!dates && o.free && o.net !== null && dates.n >= o.minNights;
  const [sel, setSel] = useState<string[]>(() => all.filter((o) => o.id === picked && ok(o)).map((o) => o.id));
  const [sell, setSell] = useState<string | null>(null);
  const chosen = all.filter((o) => sel.includes(o.id) && ok(o));
  const net = chosen.reduce((t, o) => t + (o.net ?? 0), 0);
  const floor = chosen.reduce((t, o) => t + o.floor, 0);

  // Chọn nguyên căn thì bỏ các phòng của căn đó, và ngược lại
  function toggle(h: HouseOffer, id: string) {
    setSell(null);
    setSel((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      const drop = id === h.whole?.id ? h.rooms.map((r) => r.id) : h.whole ? [h.whole.id] : [];
      return [...cur.filter((x) => !drop.includes(x)), id];
    });
  }

  const row = (h: HouseOffer, o: Offer, title: string) => (
    <label key={o.id} id={`u-${o.id}`} className={`block scroll-mt-4 rounded-md border border-black p-3 ${sel.includes(o.id) ? "bg-[#fff0fb]" : "bg-white"}`}>
      <span className="flex flex-wrap items-center gap-2">
        {ok(o) && <input type="checkbox" className="h-4 w-4" checked={sel.includes(o.id)} onChange={() => toggle(h, o.id)} />}
        <b>{title}</b>
        <span className="text-sm text-slate-500">· {o.capacity} khách{o.minNights > 1 ? ` · tối thiểu ${o.minNights} đêm` : ""}</span>
        {dates && <span className={`ml-auto rounded-full px-2.5 py-1 text-xs font-medium ${o.free ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"}`}>{o.free ? "Còn trống" : "Đã kín"}</span>}
      </span>
      {o.description && <span className="mt-1 block text-sm text-slate-600">{o.description}</span>}
      <span className="mt-1 block text-sm text-slate-600">{o.priceText}</span>
      {o.seasonText.map((t) => <span key={t} className="block text-xs text-amber-800">{t}</span>)}
      {dates && o.net !== null && <span className="mt-1 block text-sm">{dates.n} đêm · Net: <b>{vnd(o.net)}</b></span>}
      {dates && dates.n < o.minNights && <span className="mt-1 block text-sm text-red-700">Yêu cầu tối thiểu {o.minNights} đêm.</span>}
    </label>
  );

  return (
    <div className="space-y-4">
      {houses.map((h) => (
        <section key={h.id} className="card space-y-2">
          <h2 className="font-semibold">{h.name}</h2>
          {h.whole && row(h, h.whole, `Nguyên ${h.name}`)}
          {h.rooms.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{h.rooms.map((r) => row(h, r, r.name))}</div>}
        </section>
      ))}
      {dates && chosen.length === 0 && <p className="text-sm text-slate-600">Tích chọn một hoặc nhiều căn/phòng còn trống để tạo báo giá.</p>}
      {dates && chosen.length > 0 && (
        <form action={createQuoteAction} className="card grid items-end gap-2 sm:grid-cols-6">
          <input type="hidden" name="property_id" value={propertyId} />
          <input type="hidden" name="check_in" value={dates.a} /><input type="hidden" name="check_out" value={dates.b} />
          {chosen.map((o) => <input key={o.id} type="hidden" name="unit_ids" value={o.id} />)}
          <p className="text-sm sm:col-span-6">Đã chọn <b>{chosen.length}</b> mục · {dates.n} đêm · Tổng giá net: <b>{vnd(net)}</b>{floor > 0 && <> · Giá sàn: {vnd(floor)}</>}</p>
          <div className="sm:col-span-2"><label className="label">Tên khách</label><input className="input" name="guest_name" required /></div>
          <div><label className="label">SĐT khách</label><input className="input" name="guest_phone" /></div>
          <div><label className="label">Số khách</label><input className="input" name="guests" type="number" min={1} /></div>
          <div><label className="label">Giá bán cho khách (tổng)</label><input className="input" name="sell_total" inputMode="numeric" value={sell ?? String(net)} onChange={(e) => setSell(e.target.value)} required /></div>
          <div><label className="label">Tiền cọc dự kiến</label><input className="input" name="deposit" inputMode="numeric" /></div>
          <button className="btn sm:col-span-6 sm:w-fit">Tạo báo giá</button>
        </form>
      )}
    </div>
  );
}
