"use client";

import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Khối thu gọn: chỉ hiện tiêu đề, bấm mới mở. Ô nhập bên trong vẫn được gửi cùng form. */
export function Collapse({ title, hint, open, className, children }: {
  title: string; hint?: string; open?: boolean; className?: string; children: React.ReactNode;
}) {
  return (
    <details
      open={open}
      className={cn("group rounded border border-black bg-white", className)}
      // có ô nhập sai bên trong thì tự mở để người dùng thấy lỗi
      onInvalidCapture={(e) => { e.currentTarget.open = true; }}
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          {hint && <span className="block truncate text-xs text-muted-foreground">{hint}</span>}
        </span>
        <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-black/20 p-4">{children}</div>
    </details>
  );
}
