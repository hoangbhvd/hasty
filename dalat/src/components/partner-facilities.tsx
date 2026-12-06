"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/modal";
import { FacilityChecks, type FacilityOption } from "@/components/facility-checks";
import { setLinkFacilitiesAction } from "@/app/(app)/host/partners/actions";

type Props = { linkId: string; name: string; facilities: FacilityOption[]; /** null = mọi cơ sở */ approved: string[] | null };

function ScopeForm({ linkId, facilities, approved, onDone }: Props & { onDone: () => void }) {
  const router = useRouter();
  const [all, setAll] = useState(approved === null);
  const [ids, setIds] = useState(approved ?? facilities.map((f) => f.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(undefined);
      const res = await setLinkFacilitiesAction(linkId, all ? null : ids);
      setBusy(false);
      if (res.error) return setError(res.error);
      router.refresh(); onDone();
    }}>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-foreground" checked={all} onChange={(e) => setAll(e.target.checked)} />Mọi cơ sở, kể cả cơ sở thêm sau</label>
      {!all && <FacilityChecks facilities={facilities} value={ids} onChange={setIds} />}
      {!all && ids.length === 0 && <p className="text-xs text-red-700">Không chọn cơ sở nào: cộng tác viên sẽ không thấy lịch của bạn.</p>}
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <Button type="submit" size="lg" className="h-12 w-full" disabled={busy}>{busy ? "Đang lưu…" : "Lưu cơ sở"}</Button>
    </form>
  );
}

/** Dòng tóm tắt + hộp thoại chọn cơ sở mà một đối tác được cộng tác. */
export function PartnerFacilities(props: Props) {
  const names = props.approved === null ? "Mọi cơ sở" : props.facilities.filter((f) => props.approved!.includes(f.id)).map((f) => f.name).join(", ") || "Chưa mở cơ sở nào";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="rounded border border-black bg-white px-2 py-1 text-xs font-semibold">Cộng tác: {names}</span>
      <Modal trigger="Chọn cơ sở" title={`Cơ sở của ${props.name}`}>{(close) => <ScopeForm {...props} onDone={close} />}</Modal>
    </div>
  );
}
