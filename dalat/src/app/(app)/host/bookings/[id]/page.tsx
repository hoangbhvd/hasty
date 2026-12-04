import { requireUser } from "@/lib/session";
import { BookingDetail } from "@/components/booking-detail";
import { DepositFailed } from "@/components/deposit-failed";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ coc?: string }> }) {
  const { id } = await params;
  const { coc } = await searchParams;
  const user = await requireUser();
  return <>{coc === "loi" && <DepositFailed />}<BookingDetail userId={user.id} bookingId={id} viewer="HOST" /></>;
}
