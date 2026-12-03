import { redirect } from "next/navigation";

/** Đường dẫn cũ: giờ chỉ còn một trang tạo booking theo cơ sở. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  redirect(`/host/bookings/new?${new URLSearchParams(await searchParams)}`);
}
