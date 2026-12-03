import { SaveFileButton } from "@/components/save-file-button";
import { Download, MapPin, Phone, Printer } from "lucide-react";

/** Nút trên trang công khai. PNG/PDF do server (Gotenberg) dựng nên giống hệt trên mọi thiết bị, kể cả Safari/iPhone. */
export function VoucherActions({ token, code, mapsUrl, phone }: { token: string; code: string; mapsUrl: string | null; phone: string | null }) {
  const btn = "brutal-btn inline-flex h-12 items-center justify-center gap-2 px-3 text-sm font-semibold text-black";
  const tel = phone?.replace(/[^\d+]/g, "");
  return (
    <div className="no-print mx-auto w-full max-w-[430px] space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <SaveFileButton href={`/api/voucher/${token}/export?format=png`} filename={`BC-${code}.png`} className={`${btn} bg-primary`}><Download className="size-4" /> Tải ảnh gửi Zalo (PNG)</SaveFileButton>
        <SaveFileButton href={`/api/voucher/${token}/export?format=pdf`} filename={`BC-${code}.pdf`} className={`${btn} bg-white`}><Printer className="size-4" /> Tải file in (PDF)</SaveFileButton>
      </div>
      {(mapsUrl || tel) && (
        <div className="grid grid-cols-2 gap-3">
          {mapsUrl ? <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className={`${btn} bg-white`}><MapPin className="size-4" /> Mở Google Maps</a> : <span />}
          {tel ? <a href={`tel:${tel}`} className={`${btn} bg-white`}><Phone className="size-4" /> Gọi hotline</a> : <span />}
        </div>
      )}
    </div>
  );
}
