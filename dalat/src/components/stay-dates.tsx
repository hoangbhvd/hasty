"use client";

import { useState } from "react";
import { Field } from "@/components/form-fields";
import { Input } from "@/components/ui/input";
import { addDays } from "@/lib/format";

const valid = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/**
 * Cặp ô Check-in / Check-out: check-out luôn sau check-in. Chọn check-in thì ô check-out khoá mọi ngày từ check-in trở về trước,
 * và tự nhảy sang ngày hôm sau nếu đang trống hoặc không còn hợp lệ.
 */
export function StayDates({ defaultIn = "", defaultOut = "", min, prefix = "" }: { defaultIn?: string; defaultOut?: string; /** ngày check-in sớm nhất được chọn */ min?: string; /** tiền tố id khi trang có nhiều form */ prefix?: string }) {
  const next = (d: string) => (valid(d) ? addDays(d, 1) : "");
  const [checkIn, setIn] = useState(defaultIn);
  const [checkOut, setOut] = useState(defaultOut && defaultOut > defaultIn ? defaultOut : next(defaultIn));
  return (
    <>
      <Field label="Check-in" htmlFor={`${prefix}checkIn`}>
        <Input id={`${prefix}checkIn`} name="checkIn" type="date" min={min} value={checkIn} className="h-11 text-base" required
          onChange={(e) => { const v = e.target.value; setIn(v); if (valid(v) && (!checkOut || checkOut <= v)) setOut(next(v)); }} />
      </Field>
      <Field label="Check-out" htmlFor={`${prefix}checkOut`}>
        <Input id={`${prefix}checkOut`} name="checkOut" type="date" min={next(checkIn) || (min ? next(min) : undefined)} value={checkOut} className="h-11 text-base" required
          onChange={(e) => setOut(e.target.value)} />
      </Field>
    </>
  );
}
