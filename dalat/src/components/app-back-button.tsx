"use client";

import { useSyncExternalStore } from "react";
import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const noop = () => () => {};

/** Chỉ hiện khi mở trong app đã cài ra màn hình chính (không có thanh trình duyệt nên không có nút quay lại). Khách mở bằng trình duyệt không thấy. */
export function AppBackButton() {
  const show = useSyncExternalStore(noop, standalone, () => false);
  const router = useRouter();
  if (!show) return null;
  return (
    <button type="button" onClick={() => (window.history.length > 1 ? window.history.back() : router.push("/"))}
      className="no-print brutal-btn inline-flex h-11 items-center gap-2 bg-white px-4 text-sm font-semibold text-black">
      <ArrowLeft className="size-4" /> Quay lại
    </button>
  );
}
