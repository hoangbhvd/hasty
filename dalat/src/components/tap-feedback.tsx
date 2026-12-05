"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const EVENT = "app:navigate";
/** Gọi khi chuyển trang bằng code (không qua thẻ a) để cũng hiện thanh đang tải. */
export const startNavigation = () => window.dispatchEvent(new Event(EVENT));

/** Link sẽ mở trang khác ngay trong app (bỏ qua tab mới, tải file, tel:, trang ngoài, chỉ đổi #). */
function pageLink(e: MouseEvent): HTMLAnchorElement | null {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a || a.hasAttribute("download") || (a.target && a.target !== "_self")) return null;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return null;
  return url.pathname === location.pathname && url.search === location.search ? null : a;
}

/**
 * Phản hồi khi bấm trên điện thoại: bấm link thì hiện thanh chạy trên đầu và link vừa bấm nhấp nháy cho tới khi trang mới hiện ra.
 * (Hiệu ứng lún xuống ngay lúc chạm nằm ở globals.css.)
 */
export function TapFeedback() {
  const here = `${usePathname()}?${useSearchParams()}`;
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(here);
  if (seen !== here) { setSeen(here); setBusy(false); } // trang mới đã hiện
  const pressed = useRef<Element | null>(null);

  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = pageLink(e);
      if (!a) return;
      pressed.current = a;
      a.setAttribute("data-loading", "");
      setBusy(true);
    };
    const start = () => setBusy(true);
    const touch = () => {}; // iOS Safari chỉ áp dụng :active khi trang có nghe touchstart
    document.addEventListener("click", click, true);
    document.addEventListener("touchstart", touch, { passive: true });
    window.addEventListener(EVENT, start);
    return () => {
      document.removeEventListener("click", click, true);
      document.removeEventListener("touchstart", touch);
      window.removeEventListener(EVENT, start);
    };
  }, []);

  useEffect(() => {
    if (!busy) { pressed.current?.removeAttribute("data-loading"); pressed.current = null; return; }
    const t = setTimeout(() => setBusy(false), 10_000); // phòng khi không đổi trang (vd bị chuyển hướng về chỗ cũ)
    return () => clearTimeout(t);
  }, [busy]);

  return busy ? <div role="progressbar" aria-label="Đang tải trang" className="nav-progress no-print" /> : null;
}
