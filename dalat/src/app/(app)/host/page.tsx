import { redirect } from "next/navigation";

// Màn hình chính của Chủ nhà là Lịch
export default function HostHome() {
  redirect("/host/calendar");
}
