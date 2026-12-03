import Link from "next/link";
import { requireUser } from "@/lib/session";
import { GroupBookingPlanner, type PlannerParams } from "@/components/group-booking-planner";

export default async function HostNewBookingPage({ searchParams }: { searchParams: Promise<PlannerParams> }) {
  const sp = await searchParams;
  const user = await requireUser();
  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/host/calendar" className="text-sm text-muted-foreground">← Lịch</Link>
      <h1 className="text-2xl font-semibold">Tạo booking</h1>
      <GroupBookingPlanner as="HOST" userId={user.id} basePath="/host/bookings/new" params={sp} />
    </div>
  );
}
