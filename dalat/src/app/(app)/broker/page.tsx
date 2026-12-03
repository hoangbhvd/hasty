import { redirect } from "next/navigation";

// Màn hình chính của CTV là Lịch
export default function BrokerHome() {
  redirect("/broker/calendar");
}
