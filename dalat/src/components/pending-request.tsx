"use client";

import { useState } from "react";
import { ActionButton } from "@/components/action-button";
import { FacilityChecks, type FacilityOption } from "@/components/facility-checks";
import { TIER_LABEL, enumOptions } from "@/lib/labels";
import { approveRequestAction, rejectRequestAction, respondFacilityAction } from "@/app/(app)/host/partners/actions";

function TierSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select aria-label="Hạng giá" value={value} onChange={(e) => onChange(e.target.value)} className="brutal-input h-11 px-2 text-base">
      {enumOptions(TIER_LABEL).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** Yêu cầu cộng tác ở một cơ sở. `askTier`: CTV mới thì chọn hạng giá. */
export function FacilityRequestActions({ accessId, name, facility, askTier }: { accessId: string; name: string; facility: string; askTier: boolean }) {
  const [tier, setTier] = useState("STANDARD");
  return (
    <div className="flex flex-wrap items-center gap-2">
      {askTier && <TierSelect value={tier} onChange={setTier} />}
      <ActionButton action={() => respondFacilityAction(accessId, true, tier)} className="h-11 bg-primary">Chấp nhận</ActionButton>
      <ActionButton action={() => respondFacilityAction(accessId, false, tier)} confirm={`Từ chối ${name} ở ${facility}?`} className="h-11">Từ chối</ActionButton>
    </div>
  );
}

/** Yêu cầu từ link mời (chưa nêu cơ sở): chủ nhà chọn cơ sở, hạng giá rồi Chấp nhận, hoặc Từ chối. */
export function PendingActions({ linkId, name, facilities }: { linkId: string; name: string; facilities: FacilityOption[] }) {
  const [tier, setTier] = useState("STANDARD");
  const [ids, setIds] = useState(() => facilities.map((f) => f.id));
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">Chọn cơ sở cho cộng tác</p>
      <FacilityChecks facilities={facilities} value={ids} onChange={setIds} />
      <div className="flex flex-wrap items-center gap-2">
        <TierSelect value={tier} onChange={setTier} />
        <ActionButton action={() => approveRequestAction(linkId, tier, ids)} className="h-11 bg-primary">Chấp nhận</ActionButton>
        <ActionButton action={() => rejectRequestAction(linkId)} confirm={`Từ chối ${name}?`} className="h-11">Từ chối</ActionButton>
      </div>
    </div>
  );
}
