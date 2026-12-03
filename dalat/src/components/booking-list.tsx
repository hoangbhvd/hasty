import Link from "next/link";
import { BookingActions, GroupActions } from "@/components/booking-actions";
import { defaultRentalLabel, isSolo, placeName } from "@/lib/rental-label";
import { Badge, BOOKING_TONE } from "@/components/ui/badge";
import { formatDateTimeVi, formatDateVi, formatVnd } from "@/lib/format";

export type BookingRow = {
  id: string; bookingCode: string; status: string; bookingType: string; guestName: string; guestPhone: string | null;
  guestCount: number; childCount?: number; checkIn: Date; checkOut: Date; holdExpiresAt: Date | null;
  guestTotalPrice: unknown; hostNetPrice: unknown; commissionAmount: unknown;
  propertyName: string; roomNames: string[]; brokerName: string | null; manualRoomInfo: string | null;
  groupId?: string | null;
  facilityName: string | null; solo: boolean;
};

/** Các dòng cùng một booking nhiều căn gộp làm một: ghép tên căn/phòng, cộng tiền. */
function mergeGroups(rows: BookingRow[]) {
  const groups = new Map<string, BookingRow[]>();
  for (const r of rows) { const k = r.groupId ?? r.id; groups.set(k, [...(groups.get(k) ?? []), r]); }
  return [...groups.values()].map((g) => {
    const alive = g.filter((r) => r.status !== "CANCELLED");
    const list = alive.length ? alive : g;
    const total = (k: "guestTotalPrice" | "hostNetPrice" | "commissionAmount") => list.reduce((s, r) => s + Number(r[k]), 0);
    const first = [...list].sort((a, b) => a.bookingCode.localeCompare(b.bookingCode))[0];
    const what = defaultRentalLabel(list.map((r) => ({ bookingType: r.bookingType, manualRoomInfo: r.manualRoomInfo, property: { name: r.propertyName, solo: r.solo }, rooms: r.roomNames.map((name) => ({ room: { name } })) })));
    return {
      b: list.length === 1 ? first : { ...first, status: list.find((r) => r.status === "HOLDING")?.status ?? first.status, guestTotalPrice: total("guestTotalPrice"), hostNetPrice: total("hostNetPrice"), commissionAmount: total("commissionAmount") },
      what: list.length > 1 ? [first.facilityName, what].filter(Boolean).join(": ") : null,
      statuses: g.length > 1 ? g.map((r) => r.status) : null,
    };
  });
}

export const STATUS_LABEL: Record<string, string> = {
  HOLDING: "Đang giữ", CONFIRMED: "Đã xác nhận", CHECKED_IN: "Đang ở", CHECKED_OUT: "Đã trả phòng", CANCELLED: "Đã huỷ",
};
/** Màu thanh booking trên lịch (cùng bảng màu với Badge trạng thái). */
import { STATUS_STYLE } from "@/lib/status-style";
export { STATUS_STYLE };

export function BookingList({ rows, viewer, showProperty = true }: { rows: BookingRow[]; viewer: "HOST" | "BROKER"; showProperty?: boolean }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Chưa có booking.</p>;
  return (
    <ul className="divide-y divide-black rounded border border-black bg-white">
      {mergeGroups(rows).map(({ b, what, statuses }) => (
        <li key={b.id} id={`b-${b.id}`} className="scroll-mt-20 space-y-2 p-3 target:bg-muted/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium">
              {b.guestName} <span className="font-mono text-sm font-normal text-muted-foreground">· {b.bookingCode}</span>
            </div>
            <Badge tone={BOOKING_TONE[b.status]}>{STATUS_LABEL[b.status]}</Badge>
          </div>
          <div className="text-sm text-muted-foreground">
            {what ? <>{what} · </> : showProperty && <>{b.propertyName} · </>}
            {formatDateVi(b.checkIn)} → {formatDateVi(b.checkOut)} · {b.guestCount} NL{b.childCount ? `, ${b.childCount} TE` : ""}
            {!what && b.bookingType === "ROOMS" && b.roomNames.length > 0 && <> · {b.roomNames.join(", ")}</>}
            {!what && b.manualRoomInfo && <> · {b.manualRoomInfo}</>}
            {b.guestPhone && <> · {b.guestPhone}</>}
            {viewer === "HOST" && b.brokerName && <> · CTV {b.brokerName}</>}
          </div>
          <div className="money-num text-sm">
            Khách trả: <strong>{formatVnd(b.guestTotalPrice)}</strong>
            {viewer === "HOST" ? <> · Chủ nhận: {formatVnd(b.hostNetPrice)}</> : <> · Net: {formatVnd(b.hostNetPrice)} · Hoa hồng: {formatVnd(b.commissionAmount)}</>}
          </div>
          {b.status === "HOLDING" && b.holdExpiresAt && (
            <div className="money-num text-sm font-semibold">⏱ Giữ đến {formatDateTimeVi(b.holdExpiresAt)}</div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {statuses ? <GroupActions id={b.id} statuses={statuses} /> : <BookingActions id={b.id} status={b.status} />}
            <Link href={`/${viewer === "HOST" ? "host" : "broker"}/bookings/${b.id}`} className="brutal-btn inline-flex h-9 items-center bg-white px-3 text-sm text-black">Chi tiết · Thanh toán</Link>
          </div>
        </li>
      ))}
    </ul>
  );
}

export const bookingInclude = {
  property: { select: { name: true, facility: { select: { name: true, _count: { select: { properties: true } } } } } },
  rooms: { include: { room: { select: { name: true } } } },
  broker: { select: { fullName: true } },
} as const;

export function toRow(b: {
  id: string; bookingCode: string; status: string; bookingType: string; guestName: string; guestPhone: string | null;
  guestCount: number; childCount?: number; checkIn: Date; checkOut: Date; holdExpiresAt: Date | null; manualRoomInfo: string | null;
  guestTotalPrice: unknown; hostNetPrice: unknown; commissionAmount: unknown;
  property: { name: string; facility?: { name: string; _count: { properties: number } } | null }; rooms: { room: { name: string } }[]; broker: { fullName: string } | null;
}): BookingRow {
  return { ...b, facilityName: b.property.facility?.name ?? null, solo: isSolo(b.property.facility), propertyName: placeName(b.property), roomNames: b.rooms.map((r) => r.room.name), brokerName: b.broker?.fullName ?? null };
}
