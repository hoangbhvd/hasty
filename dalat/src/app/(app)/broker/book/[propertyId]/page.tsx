import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getBrokerVisibleProperty } from "@/lib/access";
import { GroupBookingPlanner, type PlannerParams } from "@/components/group-booking-planner";

/** Tạo booking đi từ một căn: mở cơ sở chứa căn đó, chọn sẵn căn. */
export default async function BrokerBookPage({
  params, searchParams,
}: {
  params: Promise<{ propertyId: string }>;
  searchParams: Promise<PlannerParams>;
}) {
  const { propertyId } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/.test(propertyId) || !(await getBrokerVisibleProperty(user.id, propertyId))) notFound();

  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/broker/bookings" className="text-sm text-muted-foreground">← Booking</Link>
      <h1 className="text-2xl font-semibold">Tạo booking</h1>
      <GroupBookingPlanner as="BROKER" userId={user.id} basePath={`/broker/book/${propertyId}`} params={{ ...sp, propertyId }} />
    </div>
  );
}
