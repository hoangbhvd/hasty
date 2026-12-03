import { randomBytes } from "node:crypto";
import { withUser } from "./db";
import { dmy, money, nightsBetween } from "./format";

/** Biến dùng trong mẫu. Tên giữ theo mẫu Cottown ({{TEN_KHACH}}, {{CHECK_IN}}...). */
export const VARIABLES: { key: string; label: string; sample: string }[] = [
  { key: "MA_BOOKING", label: "Mã booking", sample: "A1B2C3D4" },
  { key: "TEN_KHACH", label: "Tên khách", sample: "NGUYỄN VĂN A" },
  { key: "SO_DIEN_THOAI", label: "SĐT khách", sample: "0900 000 000" },
  { key: "SO_LUONG_KHACH", label: "Số khách", sample: "4" },
  { key: "CHECK_IN", label: "Ngày nhận phòng", sample: "04/12/2026" },
  { key: "CHECK_OUT", label: "Ngày trả phòng", sample: "06/12/2026" },
  { key: "SO_DEM", label: "Số đêm", sample: "2" },
  { key: "TEN_CO_SO", label: "Tên cơ sở", sample: "Cottown" },
  { key: "DIA_CHI", label: "Địa chỉ cơ sở", sample: "Đà Lạt" },
  { key: "TEN_PHONG", label: "Tên phòng", sample: "P101" },
  { key: "GIA_1_DEM", label: "Giá 1 đêm", sample: "900.000" },
  { key: "THANH_TIEN", label: "Thành tiền", sample: "1.800.000" },
  { key: "DA_COC", label: "Đã cọc", sample: "500.000" },
  { key: "CON_LAI", label: "Còn lại", sample: "1.300.000" },
  { key: "GHI_CHU", label: "Ghi chú", sample: "Check-in sau 14h" },
  { key: "NGUOI_BAN", label: "Người bán (tên)", sample: "Nguyễn Chủ" },
  { key: "SDT_NGUOI_BAN", label: "Người bán (SĐT)", sample: "0911 111 111" },
  { key: "NGAY_TAO", label: "Ngày lập", sample: "16/11/2026" },
];

export const SAMPLE_VARS: Record<string, string> = Object.fromEntries(VARIABLES.map((v) => [v.key, v.sample]));

/**
 * Mẫu mặc định: một trang A4 (794×1123px) với các phần tử đặt vị trí tự do, kéo/đổi cỡ bằng chuột trong trình soạn.
 * Cũng là điểm bắt đầu khi tạo mẫu mới.
 */
const rows: [string, string][] = [
  ["Khách hàng", "{{TEN_KHACH}}"], ["Số điện thoại", "{{SO_DIEN_THOAI}}"], ["Số khách", "{{SO_LUONG_KHACH}}"],
  ["Phòng", "{{TEN_PHONG}}"], ["Nhận phòng", "{{CHECK_IN}}"], ["Trả phòng", "{{CHECK_OUT}} ({{SO_DEM}} đêm)"],
  ["Thành tiền", "<b>{{THANH_TIEN}} VND</b>"], ["Đã đặt cọc", "{{DA_COC}} VND"], ["Còn lại", "<b>{{CON_LAI}} VND</b>"],
];
export const STARTER_HTML = `<div class="hm-page">
<div id="s-band"></div>
<div id="s-title">XÁC NHẬN ĐẶT PHÒNG</div>
<div id="s-sub">{{TEN_CO_SO}} · {{DIA_CHI}}</div>
<div id="s-code">Mã booking: <b>{{MA_BOOKING}}</b> · Ngày lập: {{NGAY_TAO}}</div>
${rows.map(([k, v], i) => `<div id="k${i}" class="lbl">${k}</div><div id="v${i}" class="val">${v}</div><div id="l${i}" class="ln"></div>`).join("\n")}
<div id="s-note">Ghi chú: {{GHI_CHU}}</div>
<div id="s-foot">Người lập: {{NGUOI_BAN}} · {{SDT_NGUOI_BAN}}<br>Cảm ơn quý khách đã lựa chọn chúng tôi.</div>
</div>`;

export const STARTER_CSS = `body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#333;font-size:15px}
.hm-page{position:relative;width:794px;height:1123px;margin:0 auto;background:#fff;overflow:hidden}
.hm-page div{position:absolute;box-sizing:border-box}
#s-band{left:0;top:0;width:794px;height:120px;background:#0f766e}
#s-title{left:40px;top:34px;width:714px;text-align:center;color:#fff;font-size:28px;font-weight:bold;letter-spacing:1px}
#s-sub{left:40px;top:78px;width:714px;text-align:center;color:#fff;font-size:14px}
#s-code{left:40px;top:142px;width:714px;text-align:center;color:#64748b}
.lbl{left:50px;width:200px;color:#64748b}
.val{left:260px;width:480px}
.ln{left:40px;width:714px;height:1px;background:#e2e8f0}
${rows.map((_, i) => `#k${i},#v${i}{top:${196 + i * 44}px}#l${i}{top:${196 + i * 44 + 30}px}`).join("\n")}
#s-note{left:50px;top:620px;width:690px}
#s-foot{left:40px;top:700px;width:714px;text-align:center;color:#64748b;font-size:14px;line-height:1.6}`;

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Dữ liệu biến cho một booking mà người dùng được phép lập xác nhận. null nếu không được. */
export async function loadConfirmationVars(uid: string, bookingId: string): Promise<Record<string, string> | null> {
  return withUser(uid, async (q) => {
    const [b] = await q<{
      id: string; guest_name: string; guest_phone: string | null; guests: number | null; check_in: string; check_out: string;
      sell_total: number; deposit_amount: number; note: string | null; status: string; broker_id: string | null;
      unit_name: string; property_name: string; address: string | null; owner_id: string;
      owner_name: string; owner_phone: string | null; broker_name: string | null; broker_phone: string | null;
    }>(
      `select b.id, b.guest_name, b.guest_phone, b.guests, b.check_in, b.check_out, b.sell_total, b.deposit_amount, b.note, b.status, b.broker_id,
              booking_label(b.unit_id, b.extra_unit_ids) unit_name, p.name property_name, p.address, p.owner_id,
              op.full_name owner_name, op.phone owner_phone, bp.full_name broker_name, bp.phone broker_phone
       from bookings b join units u on u.id=b.unit_id join properties p on p.id=u.property_id
       join profiles op on op.id=p.owner_id left join profiles bp on bp.id=b.broker_id
       where b.id=$1`, [bookingId]);
    if (!b) return null;
    // Người "bán" cho khách mới lập xác nhận: broker của booking, hoặc chủ với booking chủ tự nhập.
    const seller = b.broker_id ? b.broker_id === uid : b.owner_id === uid;
    if (!seller || !["holding", "deposit_reported", "confirmed"].includes(b.status)) return null;
    const nights = nightsBetween(b.check_in, b.check_out);
    const bySeller = b.broker_id ? { n: b.broker_name, p: b.broker_phone } : { n: b.owner_name, p: b.owner_phone };
    return {
      MA_BOOKING: b.id.slice(0, 8).toUpperCase(),
      TEN_KHACH: b.guest_name, SO_DIEN_THOAI: b.guest_phone ?? "", SO_LUONG_KHACH: b.guests ? String(b.guests) : "",
      CHECK_IN: dmy(b.check_in), CHECK_OUT: dmy(b.check_out), SO_DEM: String(nights),
      TEN_CO_SO: b.property_name, DIA_CHI: b.address ?? "", TEN_PHONG: b.unit_name,
      GIA_1_DEM: money(b.sell_total / nights), THANH_TIEN: money(b.sell_total),
      DA_COC: money(b.deposit_amount), CON_LAI: money(b.sell_total - b.deposit_amount),
      GHI_CHU: b.note ?? "", NGUOI_BAN: bySeller.n ?? "", SDT_NGUOI_BAN: bySeller.p ?? "",
      NGAY_TAO: dmy(new Date().toISOString().slice(0, 10)),
    };
  });
}

/**
 * Ghép biến vào mẫu, trả về {html, headers}. Mẫu do người dùng tự soạn nên tài liệu được cô lập
 * bằng CSP sandbox (opaque origin, không đọc được cookie/DOM của app) và chỉ cho chạy đúng
 * script in của chúng ta (nonce), chặn mọi script trong mẫu.
 */
export function renderConfirmation(html: string, css: string, vars: Record<string, string>) {
  const nonce = randomBytes(16).toString("base64");
  // {{KEY}} hoặc {{KEY|upper}} (in hoa, như mẫu Cottown cũ); biến lạ giữ nguyên để người dùng thấy lỗi gõ
  const body = html.replace(/\{\{([A-Z0-9_]+)(\|upper)?\}\}/g, (m, k: string, up?: string) =>
    k in vars ? esc(up ? vars[k].toLocaleUpperCase("vi-VN") : vars[k]) : m);
  const doc = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Xác nhận booking</title>
<style>@page{size:A4;margin:${html.includes("hm-page") ? "0" : "10mm"}}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}@media screen{body{background:#e2e8f0}.hm-page{margin:16px auto;box-shadow:0 2px 12px rgba(0,0,0,.15)}}</style>
<style>${css.replace(/<\/style/gi, "")}</style>
<style>#hm-print{position:fixed;top:12px;right:12px;z-index:99999;font:600 13px Arial;padding:10px 14px;border:0;border-radius:8px;background:#0f766e;color:#fff;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25)}@media print{#hm-print{display:none}}</style>
</head><body>${body}<button id="hm-print" type="button">In / Lưu PDF</button>
<script nonce="${nonce}">document.getElementById("hm-print").addEventListener("click",function(){window.print()})</script></body></html>`;
  return {
    html: doc,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy":
        `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline' https://fonts.googleapis.com; ` +
        `font-src https://fonts.gstatic.com data:; img-src data: https:; base-uri 'none'; form-action 'none'; ` +
        `frame-ancestors 'self'; sandbox allow-scripts allow-modals`,
      "X-Content-Type-Options": "nosniff",
    },
  };
}

/** Tách HTML+CSS từ một file HTML hoàn chỉnh (như booking_template.html) để dùng làm mẫu. */
export function importHtml(raw: string): { html: string; css: string } {
  // Font Google: <link> không giữ được trong mẫu, đổi thành @import (phải đứng đầu CSS)
  const imports = [...raw.matchAll(/<link\b[^>]*\bhref=["'](https:\/\/fonts\.googleapis\.com\/[^"']+)["'][^>]*>/gi)]
    .map((m) => `@import url("${m[1]}");`);
  const styles = [...raw.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1].trim());
  const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(raw);
  let html = body ? body[1] : raw.replace(/<head\b[\s\S]*?<\/head>/i, "").replace(/<\/?(html|body)\b[^>]*>/gi, "");
  html = html.replace(/<script\b[\s\S]*?<\/script>/gi, "").replace(/<!--[\s\S]*?-->/g, "").trim();
  // @import cũ trong <style> cũng phải lên đầu
  const css = styles.join("\n");
  const innerImports = [...css.matchAll(/@import[^;]+;/gi)].map((m) => m[0]);
  const rest = css.replace(/@import[^;]+;/gi, "");
  return { html, css: [...new Set([...imports, ...innerImports])].join("\n") + "\n" + rest };
}
