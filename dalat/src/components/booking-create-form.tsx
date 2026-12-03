"use client";

import { NightlyFieldset, nightsOf, useNightlyPrices } from "@/components/nightly-price-fields";
import { useSafeForm } from "@/lib/use-safe-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Textarea } from "@/components/form-fields";
import { createBookingAction } from "@/app/(app)/bookings/actions";

export function BookingCreateForm({
  as, propertyId, bookingType, roomIds, checkIn, checkOut, defaultGuestTotal, defaultNightly, defaultTimes, external, canHold, canInstant = true,
}: {
  as: "HOST" | "BROKER";
  propertyId: string;
  bookingType: "WHOLE_UNIT" | "ROOMS";
  roomIds: string[];
  checkIn: string;
  checkOut: string;
  defaultGuestTotal?: number;
  /** Giá gợi ý từng đêm (theo bảng giá Net), nếu có */
  defaultNightly?: number[];
  /** Giờ nhận/trả mặc định theo cấu hình căn */
  defaultTimes: { checkin_time: string; checkout_time: string };
  external: boolean;
  canHold: boolean;
  /** false: CTV thường — chỉ được "Giữ phòng 30 phút" */
  canInstant?: boolean;
}) {
  const { state, pending, disabled, ref, onSubmit } = useSafeForm(createBookingAction);
  const nightsN = nightsOf(checkIn, checkOut);
  const p = useNightlyPrices(checkIn, checkOut, Array.from({ length: nightsN }, (_, i) =>
    defaultNightly?.length === nightsN ? defaultNightly[i] : defaultGuestTotal !== undefined ? Math.round(defaultGuestTotal / nightsN) : undefined));
  return (
    <form ref={ref} onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="as" value={as} />
      <input type="hidden" name="propertyId" value={propertyId} />
      <input type="hidden" name="bookingType" value={bookingType} />
      <input type="hidden" name="checkIn" value={checkIn} />
      <input type="hidden" name="checkOut" value={checkOut} />
      {p.csv && <input type="hidden" name="nightlyPrices" value={p.csv} />}
      {roomIds.map((r) => <input key={r} type="hidden" name="roomIds" value={r} />)}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tên khách" htmlFor="guestName"><Input id="guestName" name="guestName" className="h-11 text-base" required /></Field>
        <Field label="SĐT khách" htmlFor="guestPhone"><Input id="guestPhone" name="guestPhone" type="tel" inputMode="tel" className="h-11 text-base" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Người lớn" htmlFor="guestCount"><Input id="guestCount" name="guestCount" type="number" min="1" defaultValue={2} inputMode="numeric" className="h-11 text-base" required /></Field>
          <Field label="Trẻ em" htmlFor="childCount"><Input id="childCount" name="childCount" type="number" min="0" defaultValue={0} inputMode="numeric" className="h-11 text-base" /></Field>
        </div>
        <Field label="Giờ nhận phòng" htmlFor="checkInTime"><Input id="checkInTime" name="checkInTime" type="time" defaultValue={defaultTimes.checkin_time} className="h-11 text-base" required /></Field>
        <Field label="Giờ trả phòng" htmlFor="checkOutTime"><Input id="checkOutTime" name="checkOutTime" type="time" defaultValue={defaultTimes.checkout_time} className="h-11 text-base" required /></Field>
        <Field label={as === "HOST" ? "Tổng tiền khách (đ)" : "Giá bán cho khách (đ)"} htmlFor="guestTotalPrice" hint={as === "BROKER" ? "Chênh lệch so với giá Net là hoa hồng của bạn" : undefined}>
          <Input id="guestTotalPrice" name="guestTotalPrice" type="number" min="0" step="1" inputMode="numeric" value={p.total} onChange={(e) => p.setTotal(e.target.value)} className="h-11 text-base" required={external || defaultGuestTotal === undefined} />
        </Field>
        {external && (
          <>
            <Field label="Giá chủ thu về - Net (đ)" htmlFor="hostNetPrice"><Input id="hostNetPrice" name="hostNetPrice" type="number" min="0" step="1" inputMode="numeric" defaultValue={defaultGuestTotal} className="h-11 text-base" required /></Field>
            <Field label="Ghi chú phòng (nếu cần)" htmlFor="manualRoomInfo"><Input id="manualRoomInfo" name="manualRoomInfo" className="h-11 text-base" /></Field>
          </>
        )}
      </div>
      <NightlyFieldset checkIn={checkIn} p={p} />
      <Field label="Ghi chú" htmlFor="guestNote"><Textarea id="guestNote" name="guestNote" className="min-h-20" /></Field>

      {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        {canInstant && (
          <Button type="submit" name="mode" value="CONFIRM" size="lg" className="h-12 flex-1" disabled={disabled}>
            {pending ? "Đang xử lý…" : canHold ? "Đặt ngay" : "Tạo booking"}
          </Button>
        )}
        {canHold && (
          <Button type="submit" name="mode" value={"HOLD"} variant={canInstant ? "outline" : "default"} size="lg" className="h-12 flex-1" disabled={disabled}>
            Giữ phòng 30 phút
          </Button>
        )}
      </div>
    </form>
  );
}
