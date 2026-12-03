import Link from "next/link";
import { requireUser } from "@/lib/session";
import { GroupBookingPlanner } from "@/components/group-booking-planner";

export default async function BrokerGroupBookingPage({ searchParams }: { searchParams: Promise<{ checkIn?: string; checkOut?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/broker/search" className="text-sm text-muted-foreground">← Quay lại</Link>
      <h1 className="text-2xl font-semibold">Booking ghép nhiều căn</h1>
      <p className="text-sm text-muted-foreground">Một khách đặt cùng lúc nguyên căn này và phòng lẻ căn khác. Mỗi căn thành một booking riêng, tạo cùng lúc và liên kết với nhau.</p>
      <GroupBookingPlanner as="BROKER" userId={user.id} basePath="/broker/book-group" params={sp} />
    </div>
  );
}
