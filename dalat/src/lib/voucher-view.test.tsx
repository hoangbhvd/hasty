// Dựng HTML tĩnh của phiếu cho cả 4 mẫu và kiểm tra nội dung / an toàn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { VoucherView } from "../components/voucher-view";
import { AVAILABLE_TEMPLATES, DEFAULT_VOUCHER_CONFIG, SAMPLE_TEXTS, isA4Template, TEMPLATE_IDS, parseVoucherConfig } from "./voucher-config";
import { qrPath } from "./qr-svg";
import type { VoucherData } from "./voucher";

const data = (template: string, over: Partial<VoucherData["config"]["blocks"]> = {}, extra: Partial<VoucherData> = {}): VoucherData => ({
  bookingCode: "DL-2611-889", status: "CONFIRMED", propertyName: "Villa Đồi Thông", roomLabel: "Nguyên căn",
  checkIn: "2026-12-04", checkOut: "2026-12-06", nights: 2, guestName: "Nguyễn Văn Khách", guestPhone: "0352508031", address: "Hẻm 54 Hùng Vương, P.9, Đà Lạt", guestCount: 4, childCount: 2,
  pricePerNight: 2_200_000, roomTotal: 4_400_000, nightly: [], extraFees: 100_000, addons: [{ name: "Thuê xe máy", quantity: 2, guestPrice: 150_000 }],
  grandTotal: 4_800_000, paid: 2_000_000, remaining: 2_800_000, mapsUrl: "https://maps.example/x", checkinGuide: "Rẽ trái ở ngã ba thông",
  houseRules: null, caretakerPhone: "0911222333", supportPhone: "0966000002", supportLabel: "Người đặt phòng (CTV)", hasQr: true,
  config: parseVoucherConfig({
    template_id: template, branding: { brand_name: "Cottown", primary_color: "#C49C89" },
    blocks: { show_vietqr: true, ...over },
    custom_texts: { surcharge_policy: SAMPLE_TEXTS.surcharge_policy, terms_conditions: SAMPLE_TEXTS.terms_conditions, cancellation_policy: SAMPLE_TEXTS.cancellation_policy },
  }),
  ...extra,
});
const html = (v: VoucherData) => renderToStaticMarkup(<VoucherView v={v} token="11111111-1111-4111-8111-111111111111" />);

test("cả 4 mẫu đều được chọn được và có giao diện riêng", () => {
  assert.deepEqual([...AVAILABLE_TEMPLATES].sort(), [...TEMPLATE_IDS].sort());
  assert.equal(TEMPLATE_IDS.length, 5);
  for (const t of TEMPLATE_IDS) assert.equal(parseVoucherConfig({ template_id: t }).template_id, t, t);
  assert.equal(parseVoucherConfig({ template_id: "HACK" }).template_id, DEFAULT_VOUCHER_CONFIG.template_id);
});

test("mỗi mẫu hiển thị đủ thông tin khách cần: tên, ngày, tiền, còn lại, chính sách, QR", () => {
  for (const t of TEMPLATE_IDS) {
    const h = html(data(t));
    assert.ok(h.includes(`data-template="${t}"`), `${t}: thiếu data-template`);
    for (const must of [...(isA4Template(t) ? [] : ["Villa Đồi Thông"]), "Nguyễn Văn Khách", "04/12/2026", "06/12/2026", "DL-2611-889", "Cottown", "XÁC NHẬN ĐẶT PHÒNG", "Thuê xe máy", "0911222333"]) {
      assert.ok(h.includes(must), `${t}: thiếu "${must}"`);
    }
    // tiền: tổng 4.800.000đ, đã trả 2.000.000đ, còn lại 2.800.000đ
    for (const money of ["4.800.000", "2.000.000", "2.800.000", "2.200.000"]) assert.ok(h.includes(money), `${t}: thiếu ${money}`);
    assert.ok(h.includes("Chính sách phụ thu phát sinh") && h.includes("Các điều khoản và điều kiện") && h.includes("Điều khoản hủy booking"), `${t}: thiếu chính sách`);
    // Boutique không có QR thanh toán (chỉ có QR bản đồ); các mẫu khác có VietQR
    assert.equal(h.includes("/api/voucher/11111111-1111-4111-8111-111111111111/qr"), !isA4Template(t), `${t}: QR thanh toán`);
    // Boutique: biểu tượng ghim bản đồ (vẫn bấm được trong PDF); các mẫu khác: nút "Mở Google Maps" ẩn khi in
    assert.ok(h.includes('href="https://maps.example/x"') && (isA4Template(t) || h.includes("no-print")), `${t}: thiếu nút bản đồ`);
  }
});

test("các mẫu thực sự KHÁC nhau về cấu trúc (không phải cùng 1 giao diện)", () => {
  const out = Object.fromEntries(TEMPLATE_IDS.map((t) => [t, html(data(t))]));
  assert.equal(new Set(Object.values(out)).size, TEMPLATE_IDS.length);
  assert.ok(out.RECEIPT_COMPACT.includes("font-mono") && out.RECEIPT_COMPACT.includes("border-dotted") && !out.RECEIPT_COMPACT.includes("<table"));
  assert.ok(out.LUXURY_MINIMAL.includes("tracking-[0.3em]") && out.LUXURY_MINIMAL.includes("font-serif"));
  assert.ok(out.GUMROAD_BRUTAL.includes("shadow-[6px_6px_0px_0px_#000]"));
  // Boutique: bố cục A4 2 cột theo container query, màu đậm/nhạt suy ra từ màu chủ đạo, bảng giá 4 ô dạng lưới
  assert.ok(out.DALAT_BOUTIQUE.includes("@container") && out.DALAT_BOUTIQUE.includes("color-mix") && !out.DALAT_BOUTIQUE.includes("border-dotted"));
  assert.ok(out.DALAT_BOUTIQUE.includes("grid-cols-4") && out.DALAT_BOUTIQUE.includes("Giá 1 đêm"));
  // bảng giá 4 cột chỉ ở các mẫu có bảng; mẫu biên lai dùng dòng chấm
  for (const t of ["GUMROAD_BRUTAL", "LUXURY_MINIMAL"]) assert.ok(out[t].includes("Giá 1 đêm") && out[t].includes("<table"), t);
});

test("tắt khối trong cấu hình thì mẫu nào cũng ẩn khối đó", () => {
  for (const t of TEMPLATE_IDS) {
    const h = html(data(t, { show_price_table: false, show_vietqr: false, show_google_maps: false, show_terms_conditions: false, show_caretaker_phone: false }));
    assert.ok(!h.includes("Chi phí"), `${t}: vẫn có bảng giá`);
    assert.ok(!h.includes("/qr"), `${t}: vẫn có QR`);
    assert.ok(!h.includes("maps.example"), `${t}: vẫn có bản đồ`);
    assert.ok(!h.includes("Các điều khoản và điều kiện"), `${t}: vẫn có điều khoản`);
    assert.ok(!h.includes("0911222333"), `${t}: vẫn có SĐT quản gia`);
    assert.ok(h.includes("Điều khoản hủy booking"), `${t}: mất khối không tắt`);
  }
});

test("Boutique: QR là link vị trí Google Maps của cơ sở (SVG nội tuyến), tắt khối bản đồ thì mất", () => {
  const on = html(data("DALAT_BOUTIQUE"));
  assert.ok(on.includes('aria-label="Mã QR chỉ đường đến homestay"') && on.includes("<svg") && on.includes("Quét để xem vị trí"));
  const off = html(data("DALAT_BOUTIQUE", { show_google_maps: false }));
  assert.ok(!off.includes("Mã QR chỉ đường") && !off.includes("maps.example"));
  const a = qrPath("https://maps.example/x"), b = qrPath("https://maps.example/x"), c2 = qrPath("https://maps.example/y");
  assert.equal(a.d, b.d);
  assert.notEqual(a.d, c2.d);
  assert.ok(a.size >= 21 && (a.size - 17) % 4 === 0); // kích thước QR hợp lệ (phiên bản 1+)
});

test("booking đã huỷ / hết QR: hiển thị trạng thái huỷ, không có QR", () => {
  for (const t of TEMPLATE_IDS) {
    const h = html(data(t, {}, { status: "CANCELLED", hasQr: false }));
    assert.ok(h.includes("ĐÃ HUỶ"), t);
    assert.ok(!h.includes("/qr"), t);
  }
});

test("an toàn: màu chủ đạo độc hại bị loại, tên/chính sách được escape (không chèn được HTML/CSS)", () => {
  for (const t of TEMPLATE_IDS) {
    const v = data(t);
    v.config = parseVoucherConfig({
      template_id: t,
      branding: { primary_color: 'red;background:url(//evil)"><script>x</script>', brand_name: "<img src=x onerror=alert(1)>" },
      custom_texts: { terms_conditions: "<script>alert(1)</script>\n2. ok" },
    });
    const h = html(v);
    assert.ok(!h.includes("evil") && !h.includes("<script>") && !h.includes("<img src=x"), `${t}: lọt mã độc`);
    assert.ok(h.includes("&lt;img src=x onerror=alert(1)&gt;"), `${t}: tên thương hiệu không được escape`);
    // Brutal và Receipt luôn đơn sắc (đen) nên không dùng màu chủ đạo; 2 mẫu còn lại phải quay về màu mặc định
    if (t === "DALAT_BOUTIQUE" || t === "COTTOWN" || t === "LUXURY_MINIMAL") assert.ok(h.includes("#C49C89"), `${t}: phải quay về màu mặc định`);
  }
});

test("phiếu KHÔNG chứa giá Net/hoa hồng: dữ liệu đầu vào không có và HTML không có các từ khoá nội bộ", () => {
  for (const t of TEMPLATE_IDS) {
    const h = html(data(t)).toLowerCase();
    for (const k of ["hostnet", "net_price", "netprice", "commission", "hoa hồng", "công nợ"]) assert.ok(!h.includes(k), `${t}: lộ "${k}"`);
  }
});

test("giờ nhận/trả phòng: mặc định 14:00/12:00, giá trị sai bị bỏ, hiển thị trong phiếu", () => {
  assert.deepEqual(parseVoucherConfig({}).stay_times, { checkin_time: "14:00", checkout_time: "12:00" });
  assert.deepEqual(parseVoucherConfig({ stay_times: { checkin_time: "25:99", checkout_time: "11:30" } }).stay_times, { checkin_time: "14:00", checkout_time: "11:30" });
  for (const t of TEMPLATE_IDS) {
    const v = data(t);
    v.config = parseVoucherConfig({ ...v.config, stay_times: { checkin_time: "13:15", checkout_time: "10:45" } });
    const out = html(v);
    // Boutique ghi giờ kiểu phiếu giấy (13H15); các mẫu khác ghi 13:15
    if (isA4Template(t)) { assert.match(out, /13H15/, t); assert.match(out, /10H45/, t); }
    else { assert.match(out, /13:15/, t); assert.match(out, /10:45/, t); }
  }
});

test("tắt 'Tên cơ sở': không còn tên căn / tên thương hiệu trên phiếu ở mọi mẫu; bật thì có", () => {
  for (const t of TEMPLATE_IDS) {
    const on = html(data(t));
    assert.ok(on.includes("Villa Đồi Thông") || on.includes("Cottown"), `${t}: thiếu tên khi bật`);
    const off = html(data(t, { show_property_name: false }));
    assert.ok(!off.includes("Cottown") && !off.includes(">Villa Đồi Thông<"), `${t}: vẫn còn tên khi tắt`);
  }
});

test("logo không gắn crossOrigin (R2 không cho origin nội bộ của bộ dựng PDF → logo bị chặn)", () => {
  const h = html(data("DALAT_BOUTIQUE", {}, { config: parseVoucherConfig({ template_id: "DALAT_BOUTIQUE", branding: { logo_url: "https://cdn.example/logo.png" } }) }));
  assert.ok(h.includes("https://cdn.example/logo.png") && !h.includes("crossorigin"));
});

test("Cottown: hiện '8 người lớn, 2 trẻ em', ảnh trong khung vòm, đủ biến tự động; không có trẻ em thì chỉ người lớn", () => {
  const cfg = parseVoucherConfig({ template_id: "COTTOWN", branding: { cover_image_url: "https://cdn.example/a.jpg" } });
  const h = html(data("COTTOWN", {}, { config: cfg, guestCount: 8, childCount: 2 }));
  assert.ok(h.includes("8 người lớn, 2 trẻ em"));
  assert.ok(h.includes("rounded-t-[999px]") && h.includes("https://cdn.example/a.jpg"), "ảnh nằm trong khung vòm");
  assert.ok(h.includes("Tên khách: Nguyễn Văn Khách") && h.includes("Số điện thoại: 0352508031") && h.includes("Giá 1 đêm") && h.includes("Đã cọc"));
  assert.ok(!html(data("COTTOWN", {}, { config: cfg, guestCount: 3, childCount: 0 })).includes("trẻ em"));
});

test("giá từng đêm hiện trên mọi mẫu khi booking có lưu, không hiện khi rỗng", () => {
  const nightly = [{ date: "2026-12-04", amount: 1_900_000 }, { date: "2026-12-05", amount: 2_500_000 }];
  for (const t of TEMPLATE_IDS) {
    const withN = renderToStaticMarkup(<VoucherView v={data(t, {}, { nightly })} token="t" />);
    assert.match(withN, /T6 04\/12/, t);
    assert.match(withN, /2\.500\.000/, t);
    assert.doesNotMatch(renderToStaticMarkup(<VoucherView v={data(t)} token="t" />), /T6 04\/12/, t);
  }
});

test("tên thương hiệu để trống: tiêu đề chỉ có logo, không thay bằng tên cơ sở", () => {
  for (const t of ["DALAT_BOUTIQUE", "COTTOWN"]) {
    const cfg = parseVoucherConfig({ template_id: t, branding: { brand_name: "", logo_url: "https://cdn.example/logo.png" } });
    const h = html(data(t, {}, { config: cfg }));
    const header = h.slice(h.indexOf("<header"), h.indexOf("</header>"));
    assert.ok(header.includes("https://cdn.example/logo.png"), `${t}: thiếu logo`);
    assert.ok(!header.includes("Villa Đồi Thông"), `${t}: vẫn hiện tên cơ sở`);
  }
});
