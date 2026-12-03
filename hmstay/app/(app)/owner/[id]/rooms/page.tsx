import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { addUnitAction, deleteUnitAction, updateUnitAction } from "@/lib/actions";
import { ErrorBanner } from "@/components/ErrorBanner";
import { toHouses, UNIT_COLS, UnitRow } from "@/lib/units";

type Unit = UnitRow & { bookings: number };

function EditUnit({ pid, u, house }: { pid: string; u: Unit; house: boolean }) {
  const noun = house ? "căn" : "phòng";
  return (
    <div className={u.active || house ? "" : "opacity-70"}>
      <form action={updateUnitAction} className="grid items-end gap-2 sm:grid-cols-6">
        <input type="hidden" name="property_id" value={pid} /><input type="hidden" name="unit_id" value={u.id} />
        <div className="sm:col-span-3"><label className="label">Tên {noun}</label><input className="input" name="name" defaultValue={u.name} required /></div>
        <div><label className="label">Sức chứa</label><input className="input" name="capacity" type="number" min={1} defaultValue={u.capacity} /></div>
        <div><label className="label">Tối thiểu (đêm)</label><input className="input" name="min_nights" type="number" min={1} max={60} defaultValue={u.min_nights} /></div>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="active" defaultChecked={u.active} /> {house ? "Cho thuê nguyên căn" : "Cho thuê lẻ"}</label>
        <div className="sm:col-span-5"><label className="label">Mô tả (giường, diện tích, view...)</label><input className="input" name="description" defaultValue={u.description ?? ""} /></div>
        <button className="btn">Lưu {noun}</button>
      </form>
      <form action={deleteUnitAction} className="mt-1">
        <input type="hidden" name="property_id" value={pid} /><input type="hidden" name="unit_id" value={u.id} />
        <button className="text-xs text-red-700 underline disabled:text-slate-400" disabled={u.bookings > 0}>
          {u.bookings > 0 ? `Không xoá được (${u.bookings} booking) — hãy tắt cho thuê` : house ? "Xoá căn (cùng các phòng trong căn)" : "Xoá phòng"}
        </button>
      </form>
    </div>
  );
}

function AddUnit({ pid, parent }: { pid: string; parent?: string }) {
  const noun = parent ? "phòng" : "căn";
  return (
    <form action={addUnitAction} className="grid items-end gap-2 sm:grid-cols-6">
      <input type="hidden" name="property_id" value={pid} />
      {parent && <input type="hidden" name="parent_id" value={parent} />}
      <div className="sm:col-span-3"><label className="label">Tên {noun} mới</label><input className="input" name="name" placeholder={parent ? "VD: Phòng 101" : "VD: Villa A, Khách sạn"} required /></div>
      <div><label className="label">Sức chứa</label><input className="input" name="capacity" type="number" min={1} defaultValue={parent ? 2 : 6} /></div>
      <div><label className="label">Tối thiểu (đêm)</label><input className="input" name="min_nights" type="number" min={1} max={60} defaultValue={1} /></div>
      <button className={parent ? "btn-ghost" : "btn"}>+ Thêm {noun}</button>
      {!parent && <label className="flex items-center gap-2 text-sm sm:col-span-6"><input type="checkbox" name="whole" defaultChecked /> Cho thuê nguyên căn</label>}
    </form>
  );
}

export default async function RoomsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ e?: string }> }) {
  const uid = await requireUser();
  const { id } = await params;
  const { e } = await searchParams;
  const d = await withUser(uid, async (q) => {
    const [p] = await q("select 1 from properties where id=$1 and owner_id=$2", [id, uid]);
    if (!p) return null;
    const units = await q<Unit>(
      `select ${UNIT_COLS}, (select count(*)::int from bookings b where b.unit_id=units.id or units.id = any(b.extra_unit_ids)) bookings
       from units where property_id=$1 order by created_at`, [id]);
    return { units };
  });
  if (!d) notFound();
  const houses = toHouses(d.units);

  return (
    <div className="space-y-6">
      <ErrorBanner e={e} />
      <p className="text-sm text-slate-600">
        Một cơ sở (khu) gồm nhiều <b>căn</b>, mỗi căn có thể chia <b>phòng</b>. Khách sạn cũng là một căn. Đặt nguyên căn sẽ khoá mọi phòng trong căn; đặt một phòng thì căn đó không bán nguyên căn được trong những ngày ấy. Mỗi căn và phòng có giá riêng ở tab “Giá & luật”.
      </p>
      {houses.map((h) => (
        <section key={h.id} className="card space-y-4">
          <EditUnit pid={id} u={h} house />
          <div className="space-y-4 border-l-4 border-[#ffc900] pl-3">
            <h3 className="font-semibold">Phòng trong {h.name} ({h.rooms.length})</h3>
            {h.rooms.map((r) => <EditUnit key={r.id} pid={id} u={r} house={false} />)}
            <AddUnit pid={id} parent={h.id} />
          </div>
        </section>
      ))}
      <section className="card">
        <h2 className="mb-2 font-semibold">Thêm căn</h2>
        <AddUnit pid={id} />
      </section>
    </div>
  );
}
