import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { defaultRentalLabel, isSolo } from "@/lib/rental-label";
import { parseVoucherConfig, type VoucherConfig } from "@/lib/voucher-config";
import { vietQrUrl } from "@/lib/vietqr";
import { nightsBetween } from "@/lib/pricing";

/**
 * DỮ LIỆU CÔNG KHAI của trang /voucher/[token].
 * Quy tắc bảo mật tuyệt đối: KHÔNG bao giờ chứa host_net_price, commission_amount, net_price của dịch vụ,
 * công nợ, id của Host/Broker. Các trường đó không được `select` từ DB, nên không thể lọt vào kết quả.
 */
export type VoucherData = {
  bookingCode: string;
  status: "HOLDING" | "CONFIRMED" | "CHECKED_IN" | "CHECKED_OUT" | "CANCELLED";
  propertyName: string;
  roomLabel: string;
  checkIn: string; // yyyy-mm-dd
  checkOut: string;
  nights: number;
  guestName: string;
  guestPhone: string | null;
  guestCount: number; // người lớn
  childCount: number; // trẻ em
  address: string | null;
  pricePerNight: number; // giá khách trả trung bình 1 đêm (tiền phòng)
  roomTotal: number;
  /** Giá từng đêm (chỉ khi booking ≥ 2 đêm và đã lưu giá từng đêm); rỗng = chỉ hiện trung bình */
  nightly: { date: string; amount: number }[];
  extraFees: number;
  addons: { name: string; quantity: number; guestPrice: number }[];
  grandTotal: number;
  paid: number;
  remaining: number;
  mapsUrl: string | null;
  checkinGuide: string | null;
  houseRules: string | null;
  caretakerPhone: string | null;
  supportPhone: string | null;
  supportLabel: string;
  hasQr: boolean;
  config: VoucherConfig;
};

/** Giá từng đêm chỉ hiển thị khi booking ≥ 2 đêm và các đêm KHÔNG cùng giá. */
export function differingNights(nights: number, raw: unknown): { date: string; amount: number }[] {
  if (nights < 2 || !Array.isArray(raw)) return [];
  const list = raw as { date: string; amount: number }[];
  return list.every((n) => n.amount === list[0]?.amount) ? [] : list;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SELECT = {
  bookingCode: true, status: true, voucherExpiresAt: true, bookingType: true, manualRoomInfo: true,
  checkIn: true, checkOut: true, checkInTime: true, checkOutTime: true, guestName: true, guestPhone: true, guestCount: true, childCount: true,
  guestTotalPrice: true, nightlyPrices: true, extraFees: true, rentalLabel: true, groupRentalLabel: true,
  hostId: true, brokerId: true, // chỉ dùng nội bộ để tìm SĐT/ngân hàng, KHÔNG trả ra ngoài
  property: { select: { name: true, facility: { select: { name: true, voucherConfig: true, _count: { select: { properties: true } } } }, address: true, googleMapsUrl: true, checkinGuide: true, houseRules: true, caretakerPhone: true, externalHostPhone: true } },
  rooms: { select: { room: { select: { name: true } } } },
  addons: { select: { serviceName: true, quantity: true, guestPrice: true } }, // KHÔNG select netPrice
  // Khách trả (vào) và hoàn tiền cho khách (ra); chỉ giao dịch đã xác nhận
  transactions: { where: { status: "CONFIRMED", OR: [{ payerRole: "GUEST" }, { receiverRole: "GUEST" }] }, select: { amount: true, receiverRole: true } },
} satisfies Prisma.BookingSelect;

type Row = Prisma.BookingGetPayload<{ select: typeof SELECT }>;

/** Tiêu đề phiếu là tên cơ sở; căn nào được thuê ghi ở "Hình thức thuê". */
const title = (b: Row) => b.property.facility?.name ?? b.property.name;

const labelled = (b: Row) => ({ ...b, property: { name: b.property.name, solo: isSolo(b.property.facility) } });

/** Token riêng của một booking, hoặc token phiếu chung của cả đơn ghép. */
async function loadByToken(token: string) {
  if (!UUID.test(token)) return null;
  const one = await prisma.booking.findUnique({ where: { voucherToken: token }, select: SELECT });
  if (one) return { ...one, propertyName: title(one), address: one.property.address, roomLabel: one.rentalLabel?.trim() || defaultRentalLabel([labelled(one)]) };
  const group = await prisma.booking.findMany({ where: { groupVoucherToken: token }, select: SELECT, orderBy: { bookingCode: "asc" } });
  return group.length ? merge(group) : null;
}

/** Gộp các booking của đơn ghép thành một phiếu: bỏ căn đã huỷ (trừ khi huỷ hết), cộng tiền và dịch vụ. */
function merge(group: Row[]) {
  const alive = group.filter((b) => b.status !== "CANCELLED");
  const list = alive.length ? alive : group;
  const first = list[0];
  const has = (s: Row["status"]) => list.some((b) => b.status === s);
  const status: Row["status"] = !alive.length ? "CANCELLED" : has("HOLDING") ? "HOLDING" : has("CHECKED_IN") ? "CHECKED_IN"
    : list.every((b) => b.status === "CHECKED_OUT") ? "CHECKED_OUT" : "CONFIRMED";
  const nightly = list.map((b) => (Array.isArray(b.nightlyPrices) ? (b.nightlyPrices as { date: string; amount: number }[]) : null));
  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))];
  return {
    ...first,
    status,
    guestTotalPrice: list.reduce((s, b) => s + Number(b.guestTotalPrice), 0),
    extraFees: list.reduce((s, b) => s + Number(b.extraFees), 0),
    // chỉ hiện giá từng đêm khi mọi căn đều có
    nightlyPrices: nightly.every((n) => n) ? nightly[0]!.map((n, i) => ({ date: n.date, amount: nightly.reduce((s, x) => s + (x![i]?.amount ?? 0), 0) })) : null,
    addons: list.flatMap((b) => b.addons),
    transactions: list.flatMap((b) => b.transactions),
    propertyName: uniq(list.map(title)).join(" + "),
    address: uniq(list.map((b) => b.property.address)).join("; ") || null,
    roomLabel: first.groupRentalLabel?.trim() || defaultRentalLabel(list.map(labelled)),
  };
}

type Loaded = NonNullable<Awaited<ReturnType<typeof loadByToken>>>;

/** Người nhận tiền thanh toán nốt: Broker nếu booking do Broker bán, ngược lại là Host. */
async function collector(b: Loaded) {
  const id = b.brokerId ?? b.hostId;
  if (!id) return null;
  return prisma.user.findUnique({ where: { id }, select: { fullName: true, phone: true, bankId: true, bankAccountNo: true, bankAccountName: true } });
}

function compute(b: Loaded) {
  const nights = Math.max(nightsBetween(b.checkIn, b.checkOut).length, 1);
  const roomTotal = Number(b.guestTotalPrice);
  const extraFees = Number(b.extraFees);
  const addons = b.addons.map((a) => ({ name: a.serviceName, quantity: a.quantity, guestPrice: Number(a.guestPrice) }));
  const grandTotal = roomTotal + extraFees + addons.reduce((s, a) => s + a.guestPrice * a.quantity, 0);
  const paid = b.transactions.reduce((s, t) => s + (t.receiverRole === "GUEST" ? -1 : 1) * Number(t.amount), 0); // đã trừ hoàn tiền
  return { nights, roomTotal, extraFees, addons, grandTotal, paid, remaining: grandTotal - paid };
}

const isExpired = (b: { voucherExpiresAt: Date | null }, now = Date.now()) => !!b.voucherExpiresAt && b.voucherExpiresAt.getTime() <= now;

export type VoucherResult = { kind: "ok"; data: VoucherData } | { kind: "expired" } | { kind: "missing" };

/** Phân biệt link không tồn tại / đã bị thay bằng link mới (missing) với link đã hết hạn (expired). */
export async function getVoucherResult(token: string): Promise<VoucherResult> {
  const b = await loadByToken(token);
  if (!b) return { kind: "missing" };
  if (isExpired(b)) return { kind: "expired" };
  return { kind: "ok", data: await build(b) };
}

export async function getVoucherData(token: string): Promise<VoucherData | null> {
  const r = await getVoucherResult(token);
  return r.kind === "ok" ? r.data : null;
}

async function build(b: Loaded): Promise<VoucherData> {
  const c = compute(b);
  const who = await collector(b);
  const base = parseVoucherConfig(b.property.facility?.voucherConfig);
  // Giờ nhận/trả riêng của booking (nếu có) thay cho giờ mặc định của căn
  const cfg = { ...base, stay_times: { checkin_time: b.checkInTime ?? base.stay_times.checkin_time, checkout_time: b.checkOutTime ?? base.stay_times.checkout_time } };

  return {
    bookingCode: b.bookingCode,
    status: b.status,
    propertyName: b.propertyName,
    roomLabel: b.roomLabel,
    checkIn: b.checkIn.toISOString().slice(0, 10),
    checkOut: b.checkOut.toISOString().slice(0, 10),
    nights: c.nights,
    guestName: b.guestName,
    guestPhone: b.guestPhone,
    address: b.address,
    guestCount: b.guestCount,
    childCount: b.childCount,
    pricePerNight: Math.round(c.roomTotal / c.nights),
    roomTotal: c.roomTotal,
    nightly: differingNights(c.nights, b.nightlyPrices),
    extraFees: c.extraFees,
    addons: c.addons,
    grandTotal: c.grandTotal,
    paid: c.paid,
    remaining: c.remaining,
    // Chưa nhập link Google Maps thì tạo link tìm kiếm từ địa chỉ để phiếu vẫn có QR định vị
    mapsUrl: b.property.googleMapsUrl || (b.property.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address ?? b.property.address)}` : null),
    checkinGuide: b.property.checkinGuide,
    houseRules: b.property.houseRules,
    caretakerPhone: b.property.caretakerPhone,
    supportPhone: (!b.brokerId && b.property.externalHostPhone) || (who?.phone ?? null),
    supportLabel: b.brokerId ? "Người đặt phòng (CTV)" : "Chủ nhà",
    hasQr: !!(who?.bankId && who.bankAccountNo) && c.remaining > 0 && b.status !== "CANCELLED",
    config: cfg,
  };
}

/** URL VietQR (nội bộ server) — chứa số tài khoản nhận tiền nên không bao giờ được trả cho client dạng JSON. */
export async function getVoucherQrUrl(token: string): Promise<string | null> {
  const b = await loadByToken(token);
  if (!b || b.status === "CANCELLED" || isExpired(b)) return null;
  const who = await collector(b);
  const { remaining } = compute(b);
  if (!who?.bankId || !who.bankAccountNo || remaining <= 0) return null;
  return vietQrUrl({ bankId: who.bankId, accountNo: who.bankAccountNo, accountName: who.bankAccountName, amount: remaining, info: b.bookingCode });
}
