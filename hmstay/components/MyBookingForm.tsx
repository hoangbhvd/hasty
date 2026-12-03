import { saveMyBookingAction } from "@/lib/actions";
import { MyHouse, roomKey } from "@/lib/houses";

export type MyBooking = {
  id: string; units: string[]; rooms: string | null; check_in: string; check_out: string; guest_name: string; guest_phone: string | null;
  nightly_price: number; total: number; deposit: number; net_total: number; note: string | null;
};

/** Form thêm/sửa booking của cơ sở tự quản. Có `b` thì là sửa. */
export function MyBookingForm({ propertyId, houses, b }: { propertyId: string; houses: MyHouse[]; b?: MyBooking }) {
  const box = (key: string, label: string, strong?: boolean) => (
    <label key={key} className={`flex cursor-pointer items-center gap-2 rounded-md border border-black px-2.5 py-2 text-sm has-[:checked]:bg-[#ff90e8] ${strong ? "font-semibold" : ""}`}>
      <input type="checkbox" name="units" value={key} defaultChecked={b?.units.includes(key)} /> {label}
    </label>
  );
  return (
    <form action={saveMyBookingAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="property_id" value={propertyId} />
      {b && <input type="hidden" name="id" value={b.id} />}
      <div><label className="label">Check-in</label><input className="input" type="date" name="check_in" defaultValue={b?.check_in} required /></div>
      <div><label className="label">Check-out</label><input className="input" type="date" name="check_out" defaultValue={b?.check_out} required /></div>
      <div className="sm:col-span-2">
        <label className="label">Phòng khác (nhập tay, không kiểm tra trùng)</label>
        <input className="input" name="rooms" defaultValue={b?.rooms ?? ""} placeholder="VD: 2 phòng đơn" />
      </div>
      {houses.length > 0 && (
        <fieldset className="space-y-2 sm:col-span-2 lg:col-span-4">
          <legend className="label">Chọn căn / phòng (chọn được nhiều)</legend>
          {houses.map((h) => (
            <div key={h.name} className="flex flex-wrap items-center gap-2">
              {box(h.name, `Nguyên ${h.name}`, true)}
              {h.rooms.map((r) => box(roomKey(h.name, r), r))}
            </div>
          ))}
        </fieldset>
      )}
      <div><label className="label">Tên khách</label><input className="input" name="guest_name" defaultValue={b?.guest_name} required /></div>
      <div><label className="label">SĐT khách</label><input className="input" name="guest_phone" inputMode="tel" defaultValue={b?.guest_phone ?? ""} /></div>
      <div><label className="label">Giá bán / đêm (cả booking)</label><input className="input" name="nightly_price" inputMode="numeric" defaultValue={b?.nightly_price || ""} placeholder="VD: 1500000" /></div>
      <div><label className="label">Tổng tiền (trống = giá × số đêm)</label><input className="input" name="total" inputMode="numeric" defaultValue={b?.total || ""} /></div>
      <div><label className="label">Đã cọc</label><input className="input" name="deposit" inputMode="numeric" defaultValue={b?.deposit || ""} /></div>
      <div><label className="label">Giá vốn / net (để tính lãi)</label><input className="input" name="net_total" inputMode="numeric" defaultValue={b?.net_total || ""} placeholder="Tổng chi phí" /></div>
      <div className="sm:col-span-2"><label className="label">Ghi chú</label><input className="input" name="note" defaultValue={b?.note ?? ""} /></div>
      <div className="flex items-end sm:col-span-2 lg:col-span-1"><button className="btn w-full">{b ? "Lưu thay đổi" : "Thêm booking"}</button></div>
    </form>
  );
}
