import Link from "next/link";
import { requireUser } from "@/lib/session";
import { GroupBookingPlanner, type PlannerParams } from "@/components/group-booking-planner";

export default async function BrokerNewBookingPage({ searchParams }: { searchParams: Promise<PlannerParams> }) {
  const sp = await searchParams;
  const user = await requireUser();
  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/broker/bookings" className="text-sm text-muted-foreground">← Booking</Link>
      <h1 className="text-2xl font-semibold">Tạo booking</h1>
      <GroupBookingPlanner as="BROKER" userId={user.id} basePath="/broker/book-group" params={sp} />
    </div>
  );
}
