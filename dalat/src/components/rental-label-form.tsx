"use client";

import { useSafeForm } from "@/lib/use-safe-form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/form-fields";
import { setRentalLabelAction } from "@/app/(app)/voucher-actions";

export function RentalLabelForm({ bookingId, value, fallback }: { bookingId: string; value: string; fallback: string }) {
  const { state, pending, disabled, ref, onSubmit } = useSafeForm(setRentalLabelAction.bind(null, bookingId));
  return (
    <form ref={ref} onSubmit={onSubmit} className="space-y-2">
      <Field label="Hình thức thuê (hiện trên phiếu)" htmlFor="rentalLabel" hint={`Để trống = ${fallback}`}>
        <div className="flex gap-2">
          <Input key={value} id="rentalLabel" name="rentalLabel" maxLength={200} defaultValue={value || fallback} className="h-10 min-w-0 flex-1 text-base" />
          <Button type="submit" variant="outline" className="h-10" disabled={disabled}>{pending ? "Đang lưu…" : "Lưu"}</Button>
        </div>
      </Field>
      {state?.error && <p role="alert" className="text-xs font-medium text-red-700">{state.error}</p>}
    </form>
  );
}
