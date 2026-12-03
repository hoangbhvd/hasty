"use client";

import { ActionButton } from "@/components/action-button";
import { transitionAction, transitionGroupAction } from "@/app/(app)/bookings/actions";

export function BookingActions({ id, status }: { id: string; status: string }) {
  const run = (a: "CONFIRM" | "CHECK_IN" | "CHECK_OUT" | "CANCEL") => () => transitionAction(id, a);
  return (
    <div className="flex flex-wrap gap-2">
      {status === "HOLDING" && <ActionButton action={run("CONFIRM")}>Xác nhận</ActionButton>}
      {status === "CONFIRMED" && <ActionButton action={run("CHECK_IN")}>Check-in</ActionButton>}
      {status === "CHECKED_IN" && <ActionButton action={run("CHECK_OUT")}>Check-out</ActionButton>}
      {(status === "HOLDING" || status === "CONFIRMED") && (
        <ActionButton action={run("CANCEL")} confirm="Huỷ booking này?" className="bg-destructive">Huỷ</ActionButton>
      )}
    </div>
  );
}

/** Nút cho cả đơn ghép: chỉ hiện thao tác mà ít nhất một booking trong đơn làm được. */
export function GroupActions({ id, statuses }: { id: string; statuses: string[] }) {
  const run = (a: "CONFIRM" | "CHECK_IN" | "CHECK_OUT" | "CANCEL") => () => transitionGroupAction(id, a);
  return (
    <div className="flex flex-wrap gap-2">
      {statuses.includes("HOLDING") && <ActionButton action={run("CONFIRM")} className="bg-primary">Xác nhận cả đơn</ActionButton>}
      {statuses.includes("CONFIRMED") && <ActionButton action={run("CHECK_IN")}>Check-in cả đơn</ActionButton>}
      {statuses.includes("CHECKED_IN") && <ActionButton action={run("CHECK_OUT")}>Check-out cả đơn</ActionButton>}
      {(statuses.includes("HOLDING") || statuses.includes("CONFIRMED")) && (
        <ActionButton action={run("CANCEL")} confirm="Huỷ TẤT CẢ booking trong đơn ghép này?" className="bg-destructive">Huỷ cả đơn</ActionButton>
      )}
    </div>
  );
}
