import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { BookingList, bookingInclude, toRow } from "@/components/booking-list";
import { Collapse } from "@/components/collapse";

export default async function HostBookingsPage() {
  const user = await requireUser();
  const rows = (await prisma.booking.findMany({
    where: { hostId: user.id },
    orderBy: { checkIn: "desc" },
    take: 100,
    include: bookingInclude,
  })).map(toRow);

  const holding = rows.filter((r) => r.status === "HOLDING");
  const active = rows.filter((r) => r.status === "CONFIRMED" || r.status === "CHECKED_IN").reverse();
  const done = rows.filter((r) => r.status === "CHECKED_OUT" || r.status === "CANCELLED");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Booking</h1>
        <Link href="/host/bookings/new" className="inline-flex h-11 items-center brutal-btn bg-primary px-4 text-sm text-black">+ Tạo booking</Link>
      </div>
      {holding.length > 0 && <section className="space-y-2"><h2 className="font-semibold">Đang giữ phòng</h2><BookingList rows={holding} viewer="HOST" /></section>}
      <section className="space-y-2"><h2 className="font-semibold">Sắp tới / đang ở</h2><BookingList rows={active} viewer="HOST" /></section>
      {done.length > 0 && <Collapse title={`Đã xong / đã huỷ (${done.length})`}><BookingList rows={done} viewer="HOST" /></Collapse>}
    </div>
  );
}
