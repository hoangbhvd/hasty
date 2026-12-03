"use client";

import { useEffect, useState } from "react";
import { Loader2, Share2, X } from "lucide-react";

type Ready = { file: File; url: string };

/**
 * Tải file mà KHÔNG rời trang. Trên iPhone (nhất là app đã thêm ra màn hình chính) mở thẳng link file sẽ kẹt ở màn xem file,
 * không có nút quay lại. Vì vậy: lấy file về trước, trên điện thoại hiện khung có nút "Lưu / Gửi" (bảng chia sẻ của máy) và "Đóng";
 * trên máy tính thì tải xuống như bình thường.
 */
export function SaveFileButton({ href, filename, className, ariaLabel, busyLabel = "Đang tạo file…", children }: { href: string; filename: string; className?: string; ariaLabel?: string; busyLabel?: string; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<Ready | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => () => { if (ready) URL.revokeObjectURL(ready.url); }, [ready]);

  async function get() {
    setBusy(true); setError(undefined);
    try {
      const res = await fetch(href);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Không tạo được file, thử lại");
      const blob = await res.blob();
      const file = new File([blob], filename, { type: blob.type });
      const url = URL.createObjectURL(blob);
      if (window.matchMedia("(pointer: coarse)").matches) setReady({ file, url });
      else {
        const a = document.createElement("a");
        a.href = url; a.download = filename; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được, thử lại");
    } finally {
      setBusy(false);
    }
  }

  const canShare = !!ready && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [ready.file] });
  const image = ready?.file.type.startsWith("image/");
  return (
    <>
      <button type="button" onClick={get} disabled={busy} className={className} aria-label={ariaLabel}>
        {busy ? <><Loader2 className="size-4 animate-spin" /> {busyLabel}</> : children}
      </button>
      {error && <p role="alert" className="col-span-full text-sm font-medium text-red-700">{error}</p>}
      {ready && (
        <div role="dialog" aria-modal="true" aria-label="File đã sẵn sàng" className="fixed inset-0 z-50 flex flex-col gap-3 bg-black/85 p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => setReady(null)} className="brutal-btn inline-flex h-12 items-center gap-2 self-start bg-white px-4 text-sm font-semibold text-black"><X className="size-4" /> Quay lại</button>
          <div className="min-h-0 flex-1 overflow-auto">
            {image
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={ready.url} alt={filename} className="mx-auto w-full max-w-[820px] bg-white" />
              : <p className="mx-auto mt-16 max-w-xs rounded border border-black bg-white p-4 text-center text-sm text-black"><b className="block break-all">{filename}</b>File đã tạo xong. Bấm nút bên dưới để lưu vào Tệp hoặc gửi cho khách.</p>}
          </div>
          {canShare ? (
            <button type="button" className="brutal-btn inline-flex h-12 items-center justify-center gap-2 bg-primary text-sm font-semibold text-black"
              onClick={() => navigator.share({ files: [ready.file] }).catch(() => { /* người dùng đóng bảng chia sẻ */ })}>
              <Share2 className="size-4" /> Lưu / Gửi Zalo
            </button>
          ) : (
            <p className="text-center text-sm text-white">{image ? "Nhấn giữ vào ảnh để lưu." : "Máy này không hỗ trợ chia sẻ file. Hãy mở link phiếu bằng Safari để tải."}</p>
          )}
        </div>
      )}
    </>
  );
}
