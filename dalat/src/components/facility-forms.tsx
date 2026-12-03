"use client";

import { useSafeForm } from "@/lib/use-safe-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/components/form-fields";
import { movePropertyAction, saveFacilityAction } from "@/app/(app)/host/facilities/actions";

export function FacilityForm({ as = "host", id = "", defaults }: { as?: "host" | "broker"; id?: string; defaults?: { name: string; address: string | null; googleMapsUrl: string | null } }) {
  const { state, pending, disabled, ref, onSubmit } = useSafeForm(saveFacilityAction.bind(null, as, id));
  return (
    <form ref={ref} onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
      <Field label="Tên cơ sở" htmlFor={`fn-${id}`}><Input id={`fn-${id}`} name="name" defaultValue={defaults?.name} placeholder="VD: Cottown Đà Lạt" className="h-11 text-base" required /></Field>
      <Field label="Địa chỉ" htmlFor={`fa-${id}`} hint="Áp cho mọi căn trong cơ sở"><Input id={`fa-${id}`} name="address" defaultValue={defaults?.address ?? ""} className="h-11 text-base" /></Field>
      <Field label="Link Google Maps" htmlFor={`fm-${id}`}><Input id={`fm-${id}`} name="googleMapsUrl" type="url" defaultValue={defaults?.googleMapsUrl ?? ""} className="h-11 text-base" /></Field>
      <div className="flex items-end"><Button type="submit" className="h-11" disabled={disabled}>{pending ? "Đang lưu…" : id ? "Lưu cơ sở" : "Tạo cơ sở"}</Button></div>
      {state?.error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}
    </form>
  );
}

export function MovePropertyForm({ as = "host", propertyId, current, facilities }: { as?: "host" | "broker"; propertyId: string; current: string; facilities: { id: string; name: string }[] }) {
  const { state, pending, disabled, ref, onSubmit } = useSafeForm(movePropertyAction.bind(null, as, propertyId));
  return (
    <form ref={ref} onSubmit={onSubmit} className="space-y-1">
      <Field label="Căn thuộc cơ sở" htmlFor="facilityId" hint="Cơ sở nhiều căn: địa chỉ và bản đồ lấy theo cơ sở">
        <div className="flex gap-2">
          <Select key={current} id="facilityId" name="facilityId" defaultValue={current} options={facilities.map((f) => ({ value: f.id, label: f.name }))} />
          <Button type="submit" variant="outline" className="h-11" disabled={disabled}>{pending ? "Đang chuyển…" : "Chuyển"}</Button>
        </div>
      </Field>
      {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    </form>
  );
}
