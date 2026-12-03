"use client";

import { useEffect, useRef } from "react";
import { useSafeForm } from "@/lib/use-safe-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select, Textarea } from "@/components/form-fields";
import { SharedFields, type FacilityValues } from "@/components/shared-fields";
import type { FormState } from "@/app/(auth)/actions";

export type ExternalDefaults = {
  ownFields?: string[]; facility?: FacilityValues | null;
  name?: string; area?: string; googleMapsUrl?: string | null; externalHostName?: string | null; externalHostPhone?: string | null;
  address?: string | null; baseWeekdayNet?: number | null; baseWeekendNet?: number | null; caretakerPhone?: string | null; checkinGuide?: string | null;
};

/** Dùng cho cả thêm mới (action = createExternalPropertyAction) và sửa (action đã bind id). */
export function ExternalPropertyForm({
  action, defaults = {}, submitLabel = "Lưu homestay", onDone, facilities, facilityId,
}: {
  /** Chỉ khi tạo: chọn cơ sở chứa căn */
  facilities?: ({ id: string; name: string } & FacilityValues)[];
  facilityId?: string;
  action: (s: FormState, fd: FormData) => Promise<FormState>;
  defaults?: ExternalDefaults;
  submitLabel?: string;
  onDone?: () => void;
}) {
  const { state, pending, disabled, ref: formRef, onSubmit } = useSafeForm(action);
  const ok = useRef(false);
  useEffect(() => {
    if (state && !state.error && !ok.current) { ok.current = true; onDone?.(); }
    if (state?.error) ok.current = false;
  }, [state, onDone]);

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3">
      {facilities && facilities.length > 0 && (
        <Field label="Thuộc cơ sở" htmlFor="facilityId">
          <Select id="facilityId" name="facilityId" defaultValue={facilityId ?? ""} options={[{ value: "", label: "+ Cơ sở mới (theo căn này)" }, ...facilities.map((f) => ({ value: f.id, label: f.name }))]} />
        </Field>
      )}
      <Field label="Tên homestay" htmlFor="ext-name"><Input id="ext-name" name="name" defaultValue={defaults.name} className="h-11 text-base" required /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Net CN–T5 (đ)"><Input name="baseWeekdayNet" type="number" min="0" step="1" inputMode="numeric" defaultValue={defaults.baseWeekdayNet ?? ""} className="h-11 text-base" /></Field>
        <Field label="Net T6–T7 (đ)"><Input name="baseWeekendNet" type="number" min="0" step="1" inputMode="numeric" defaultValue={defaults.baseWeekendNet ?? ""} className="h-11 text-base" /></Field>
      </div>
      <p className="text-sm font-semibold">Thông tin chung <span className="font-normal text-muted-foreground">(căn trong cơ sở có sẵn: để trống là theo cơ sở)</span></p>
      {/* thêm mới chưa có cơ sở: mọi ô nhập vào thành thông tin của cơ sở mới */}
      <SharedFields own={defaults} ownFields={defaults.ownFields} facility={defaults.facility ?? facilities?.find((f) => f.id === facilityId)} />
      <Field label="Hướng dẫn check-in"><Textarea name="checkinGuide" defaultValue={defaults.checkinGuide ?? ""} className="min-h-20" /></Field>
      {state?.error && <p role="alert" className="text-sm font-medium text-red-700">{state.error}</p>}
      {state?.message && <p role="status" className="text-sm font-medium text-green-800">{state.message}</p>}
      <Button type="submit" size="lg" className="h-12 w-full" disabled={disabled}>{pending ? "Đang lưu…" : submitLabel}</Button>
    </form>
  );
}
