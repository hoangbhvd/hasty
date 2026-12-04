import { randomUUID } from "node:crypto";
import { allocate } from "@/lib/split";
import { prisma } from "@/lib/db";
import { postCard, postSystemMessage } from "@/lib/booking-chat";
import { emitToUsers } from "@/lib/realtime";
import { notifyUsers } from "@/lib/notify";
import { formatVnd } from "@/lib/format";
import { ledger, type Ledger } from "@/lib/ledger";
import type { Prisma } from "@/generated/prisma/client";
import { confirmerRole, type PayerRole, type ReceiverRole } from "@/lib/tx-roles";

export class FinanceError extends Error {}
export type PartyRole = "HOST" | "BROKER";
const MAX_MONEY = 10_000_000_000;

/** Booking đầy đủ + vai trò của người xem (HOST/BROKER). null nếu không phải bên liên quan. */
export async function getBookingForParty(userId: string, bookingId: string) {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, OR: [{ hostId: userId }, { brokerId: userId }] },
    include: {
      property: { select: { id: true, name: true, sourceType: true, createdByBrokerId: true, facilityId: true, facility: { select: { voucherConfig: true } } } },
      rooms: { include: { room: { select: { name: true } } } },
      addons: { orderBy: { id: "asc" } },
      transactions: { orderBy: { createdAt: "asc" } },
      host: { select: { fullName: true, phone: true } },
      broker: { select: { fullName: true, phone: true } },
    },
  });
  if (!booking) return null;
  const role: PartyRole = booking.hostId === userId ? "HOST" : "BROKER";
  return { booking, role, external: booking.property.sourceType === "BROKER_EXTERNAL" };
}

type Loaded = NonNullable<Awaited<ReturnType<typeof getBookingForParty>>>;

async function mustParty(userId: string, bookingId: string): Promise<Loaded> {
  const l = await getBookingForParty(userId, bookingId);
  if (!l) throw new FinanceError("Không tìm thấy booking");
  return l;
}

/** Dạng tối thiểu của booking để tính sổ (dùng cả cho trang chi tiết lẫn dashboard). */
export type LedgerBooking = {
  guestTotalPrice: unknown; hostNetPrice: unknown; extraFees: unknown; status: string;
  hostId: string | null; brokerId: string | null;
  addons: { quantity: number; guestPrice: unknown; netPrice: unknown }[];
  transactions: { payerRole: PayerRole; receiverRole: ReceiverRole; amount: unknown; status: "PENDING_CONFIRM" | "CONFIRMED" | "REJECTED" }[];
};

export function bookingLedger(b: LedgerBooking): Ledger {
  return ledger(
    {
      guestTotalPrice: Number(b.guestTotalPrice), hostNetPrice: Number(b.hostNetPrice), extraFees: Number(b.extraFees),
      cancelled: b.status === "CANCELLED", hasHost: !!b.hostId, hasBroker: !!b.brokerId,
    },
    b.addons.map((a) => ({ quantity: a.quantity, guestPrice: Number(a.guestPrice), netPrice: Number(a.netPrice) })),
    b.transactions.map((t) => ({ payerRole: t.payerRole, receiverRole: t.receiverRole, amount: Number(t.amount), status: t.status })),
  );
}

const money = (n: number, label: string, min = 0) => {
  if (!Number.isInteger(n) || n < min || n > MAX_MONEY) throw new FinanceError(`${label} không hợp lệ`);
  return n;
};

// ───────── Dịch vụ đi kèm ─────────
export type AddonInput = { serviceName: string; quantity: number; guestPrice: number; netPrice: number };

export async function addAddon(userId: string, bookingId: string, i: AddonInput) {
  const { booking } = await mustParty(userId, bookingId);
  if (booking.status === "CANCELLED") throw new FinanceError("Booking đã huỷ");
  const name = i.serviceName.trim();
  if (name.length < 1 || name.length > 80) throw new FinanceError("Tên dịch vụ không hợp lệ");
  if (!Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 100) throw new FinanceError("Số lượng không hợp lệ");
  money(i.guestPrice, "Giá bán"); money(i.netPrice, "Giá Net");
  if (i.netPrice > i.guestPrice) throw new FinanceError("Giá Net không được cao hơn giá bán");
  return prisma.bookingAddon.create({ data: { bookingId, serviceName: name, quantity: i.quantity, guestPrice: i.guestPrice, netPrice: i.netPrice } });
}

export async function deleteAddon(userId: string, addonId: string) {
  const a = await prisma.bookingAddon.findUnique({ where: { id: addonId }, select: { bookingId: true } });
  if (!a) throw new FinanceError("Không tìm thấy dịch vụ");
  const { booking } = await mustParty(userId, a.bookingId);
  if (booking.status === "CANCELLED") throw new FinanceError("Booking đã huỷ");
  await prisma.bookingAddon.delete({ where: { id: addonId } });
  return a.bookingId;
}

// ───────── Phụ thu check-out ─────────
export async function setExtraFees(userId: string, bookingId: string, amount: number) {
  const { booking, role, external } = await mustParty(userId, bookingId);
  // Phụ thu thuộc về chủ nhà: Host đặt cho căn trên app; Broker chỉ đặt được cho căn ngoài app của mình
  if (role === "BROKER" && !external) throw new FinanceError("Chỉ chủ nhà mới ghi phụ thu cho căn này");
  if (!["CONFIRMED", "CHECKED_IN", "CHECKED_OUT"].includes(booking.status)) throw new FinanceError("Chỉ ghi phụ thu khi booking đã xác nhận");
  money(amount, "Phụ thu");
  return prisma.booking.update({ where: { id: bookingId }, data: { extraFees: amount } });
}

// ───────── Giao dịch ─────────
export type Direction = "GUEST>BROKER" | "GUEST>HOST" | "BROKER>HOST" | "HOST>BROKER" | "HOST>GUEST" | "BROKER>GUEST";
export type TxType = "DEPOSIT" | "BALANCE" | "COMMISSION_SETTLEMENT" | "REFUND";

const DIRECTIONS: Record<Direction, { payer: PayerRole; receiver: ReceiverRole }> = {
  "GUEST>BROKER": { payer: "GUEST", receiver: "BROKER" },
  "GUEST>HOST": { payer: "GUEST", receiver: "HOST" },
  "BROKER>HOST": { payer: "BROKER", receiver: "HOST" },
  "HOST>BROKER": { payer: "HOST", receiver: "BROKER" },
  "HOST>GUEST": { payer: "HOST", receiver: "GUEST" },     // hoàn tiền cho khách
  "BROKER>GUEST": { payer: "BROKER", receiver: "GUEST" }, // hoàn tiền cho khách
};
const ALLOWED: Record<TxType, Direction[]> = {
  DEPOSIT: ["GUEST>BROKER", "GUEST>HOST", "BROKER>HOST"],
  BALANCE: ["GUEST>BROKER", "GUEST>HOST", "BROKER>HOST"],
  COMMISSION_SETTLEMENT: ["HOST>BROKER"],
  // Hoàn tiền: giữa Host ↔ Broker, hoặc trả lại cho khách
  REFUND: ["HOST>BROKER", "BROKER>HOST", "HOST>GUEST", "BROKER>GUEST"],
};

/** Các hướng chuyển tiền hợp lệ của 1 booking (phụ thuộc có Host/Broker hay không). Homestay ngoài app: CTV vẫn ghi được tiền gửi chủ nhà. */
export function directionsFor(hasHost: boolean, hasBroker: boolean, external = false): Direction[] {
  return (Object.keys(DIRECTIONS) as Direction[]).filter((d) => {
    if (external && hasBroker && d === "BROKER>HOST") return true;
    const { payer, receiver } = DIRECTIONS[d];
    const need = (r: string) => (r === "HOST" ? hasHost : r === "BROKER" ? hasBroker : true);
    return need(payer) && need(receiver);
  });
}

export type TxInput = { direction: Direction; txType: TxType; amount: number; billImageUrl?: string | null };

type Member = Prisma.BookingGetPayload<{ include: { addons: true; transactions: true } }>;
type Dir = (typeof DIRECTIONS)[Direction];
const open = (t: { status: string }) => t.status !== "REJECTED";
/** Tổng các giao dịch chưa bị từ chối vào/ra một vai. */
const flow = (rows: Member["transactions"], role: ReceiverRole) =>
  rows.filter(open).reduce((s, t) => s + (t.receiverRole === role ? Number(t.amount) : t.payerRole === role ? -Number(t.amount) : 0), 0);

/** Chia một khoản cho các căn của booking theo phần còn thiếu (hoàn tiền: theo phần đã thu). */
function splitAmong(members: Member[], dir: Dir, amount: number) {
  let caps: number[];
  if (dir.receiver === "GUEST") {
    const rows = members.flatMap((m) => m.transactions).filter(open);
    const paid = rows.filter((r) => r.status === "CONFIRMED" && r.payerRole === "GUEST").reduce((s, r) => s + Number(r.amount), 0);
    const refunded = rows.filter((r) => r.receiverRole === "GUEST").reduce((s, r) => s + Number(r.amount), 0); // cả đã xác nhận lẫn đang chờ
    if (amount > paid - refunded) {
      throw new FinanceError(paid - refunded <= 0
        ? "Khách chưa có khoản thanh toán nào còn có thể hoàn"
        : `Chỉ có thể hoàn tối đa ${formatVnd(paid - refunded)} (khách đã trả ${formatVnd(paid)}, đã/đang hoàn ${formatVnd(refunded)})`);
    }
    caps = members.map((m) => m.transactions.filter(open).reduce((s, t) => s + (t.receiverRole === "GUEST" ? -Number(t.amount) : t.payerRole === "GUEST" && t.status === "CONFIRMED" ? Number(t.amount) : 0), 0));
  } else {
    caps = members.map((m) => {
      if (m.status === "CANCELLED" && members.some((x) => x.status !== "CANCELLED")) return 0;
      const addons = (k: "guestPrice" | "netPrice") => m.addons.reduce((s, a) => s + a.quantity * Number(a[k]), 0);
      const toHost = dir.payer === "BROKER" && dir.receiver === "HOST";
      const due = Number(toHost ? m.hostNetPrice : m.guestTotalPrice) + Number(m.extraFees) + addons(toHost ? "netPrice" : "guestPrice");
      const done = m.transactions.filter((t) => open(t) && t.payerRole === dir.payer && t.receiverRole === dir.receiver).reduce((s, t) => s + Number(t.amount), 0);
      return due - done;
    });
  }
  return allocate(amount, caps).map((x, k) => ({ id: members[k].id, amount: x })).filter((p) => p.amount > 0);
}

/** Khoá các dòng booking (theo thứ tự id) để 2 lần ghi đồng thời không cùng tính trên số cũ. */
async function lockMembers(db: Prisma.TransactionClient, ids: string[]) {
  for (const id of [...ids].sort()) await db.$queryRaw`SELECT id FROM bookings WHERE id = ${id}::uuid FOR UPDATE`;
  return db.booking.findMany({ where: { id: { in: ids } }, include: { addons: true, transactions: true }, orderBy: { bookingCode: "asc" } });
}

type TxBooking = { id: string; hostId: string | null; brokerId: string | null; bookingCode: string };
type RecordInput = {
  booking: TxBooking; ids: string[]; direction: Direction; txType: TxType; billImageUrl?: string | null;
  autoConfirm: boolean; auto?: boolean; actorId: string;
  /** tính sau khi đã khoá; ≤ 0 thì không ghi */
  amountOf: (members: Member[]) => number;
};

/** Ghi một khoản tiền cho booking (chia ra các căn), kèm tin hệ thống, thẻ trong chat và thông báo bên duyệt. */
async function record(r: RecordInput) {
  const dir = DIRECTIONS[r.direction];
  const { booking, autoConfirm } = r;
  const confirmer = confirmerRole({ payerRole: dir.payer, receiverRole: dir.receiver })!;
  const confirmerUserId = confirmer === "HOST" ? booking.hostId : booking.brokerId;
  const done = await prisma.$transaction(async (db) => {
    const members = await lockMembers(db, r.ids);
    const amount = r.amountOf(members);
    if (amount <= 0) return null;
    const parts = splitAmong(members, dir, amount);
    const groupTxId = parts.length > 1 ? randomUUID() : null;
    const made = [];
    for (const p of parts) {
      made.push(await db.transaction.create({
        data: {
          bookingId: p.id, groupTxId, payerRole: dir.payer, receiverRole: dir.receiver, amount: p.amount, txType: r.txType,
          billImageUrl: r.billImageUrl ?? null,
          status: autoConfirm ? "CONFIRMED" : "PENDING_CONFIRM",
          confirmedAt: autoConfirm ? new Date() : null,
        },
      }));
    }
    const what = `${r.auto ? "Tự ghi: " : ""}${ROUTE[r.direction]} ${formatVnd(amount)}`;
    await postSystemMessage(db, booking.id, autoConfirm
      ? `Đã ghi nhận giao dịch ${what} (${r.txType}).`
      : `Có giao dịch ${what} (${r.txType}) đang chờ ${confirmer === "HOST" ? "chủ nhà" : "CTV"} xác nhận.`);
    return { made, amount };
  }, { timeout: 15_000 });
  if (!done) return null;
  const { made, amount } = done;
  const tx = made.find((t) => t.bookingId === booking.id) ?? made[0];
  // Thẻ bill trong chat của booking (trạng thái hiển thị lấy từ DB nên tự cập nhật khi duyệt)
  const card = await postCard(prisma, tx.bookingId, "ACTION_BILL_UPLOAD", `Giao dịch ${formatVnd(amount)}`, { transactionId: tx.id, bookingId: tx.bookingId, bookingCode: booking.bookingCode });
  if (card) await emitToUsers([booking.hostId, booking.brokerId], "chat:update", { conversationId: card.conv.id });
  if (!autoConfirm && confirmerUserId !== r.actorId) await notifyUsers([confirmerUserId], `Giao dịch ${formatVnd(amount)} chờ bạn xác nhận — booking ${booking.bookingCode}`, `/${confirmer === "HOST" ? "host" : "broker"}/bookings/${booking.id}`);
  return { ...tx, amount, parts: made.length };
}

export async function createTransaction(userId: string, bookingId: string, i: TxInput) {
  const { booking, external } = await mustParty(userId, bookingId);
  const dir = DIRECTIONS[i.direction];
  if (!dir || !ALLOWED[i.txType]?.includes(i.direction)) throw new FinanceError("Loại giao dịch và hướng chuyển tiền không khớp");
  if (!directionsFor(!!booking.hostId, !!booking.brokerId, external).includes(i.direction)) throw new FinanceError("Booking này không có bên nhận/chuyển tiền đó");
  const amount = money(i.amount, "Số tiền", 1);

  // Bên xác nhận: người nhận tiền; riêng hoàn tiền cho khách thì là bên TRẢ (khách không dùng app)
  const confirmer = confirmerRole({ payerRole: dir.payer, receiverRole: dir.receiver })!;
  // Tự xác nhận khi chính bên xác nhận ghi nhận, hoặc căn ngoài app (Broker tự quản — mục 4.4)
  const autoConfirm = external || (confirmer === "HOST" ? booking.hostId : booking.brokerId) === userId;
  // Booking nhiều căn: thu một lần, chia cho từng căn theo phần còn thiếu
  const ids = (await groupMembers(userId, booking)).map((m) => m.id);
  const made = (await record({ booking, ids, direction: i.direction, txType: i.txType, billImageUrl: i.billImageUrl, autoConfirm, actorId: userId, amountOf: () => amount }))!;
  if (i.direction === "GUEST>BROKER" && autoConfirm) await forwardToHost(booking.id, userId, i.txType).catch((e) => console.error("forwardToHost", e));
  return made;
}

// ───────── Tự ghi dòng tiền qua CTV ─────────
const ROUTE: Record<Direction, string> = {
  "GUEST>BROKER": "Khách → CTV", "GUEST>HOST": "Khách → Chủ nhà", "BROKER>HOST": "CTV → Chủ nhà", "HOST>BROKER": "Chủ nhà → CTV",
  "HOST>GUEST": "Chủ nhà → Khách", "BROKER>GUEST": "CTV → Khách",
};

/** Booking có CTV (cả homestay ngoài app) và các dòng cùng đơn. */
async function brokerBooking(bookingId: string) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: { property: { select: { sourceType: true } } } });
  if (!booking?.brokerId || booking.status === "CANCELLED" || booking.status === "HOLDING") return null;
  const external = booking.property.sourceType === "BROKER_EXTERNAL";
  const ids = booking.groupId
    ? (await prisma.booking.findMany({ where: { groupId: booking.groupId, brokerId: booking.brokerId }, select: { id: true } })).map((m) => m.id)
    : [booking.id];
  return { booking, external, ids };
}

/** CTV giữ lại hoa hồng; phần tiền khách vượt hoa hồng được ghi "CTV → Chủ nhà" (chủ nhà xác nhận khi nhận được). */
export async function forwardToHost(bookingId: string, actorId: string, txType: TxType) {
  const l = await brokerBooking(bookingId);
  if (!l) return null;
  return record({
    booking: l.booking, ids: l.ids, direction: "BROKER>HOST", txType, actorId, auto: true,
    autoConfirm: l.external, // chủ ngoài app không dùng app để xác nhận
    amountOf: (members) => {
      const all = members.flatMap((m) => m.transactions);
      const g = groupLedger(members);
      return Math.min(flow(all, "BROKER") - g.commission, g.hostEntitled - flow(all, "HOST"));
    },
  });
}

/** Check-in booking qua CTV: phần khách còn nợ được ghi "Khách → CTV", rồi "CTV → Chủ nhà". */
async function recordCheckIn(bookingId: string, actorId: string) {
  const l = await brokerBooking(bookingId);
  if (!l) return;
  await record({
    booking: l.booking, ids: l.ids, direction: "GUEST>BROKER", txType: "BALANCE", actorId, auto: true,
    autoConfirm: l.external || l.booking.brokerId === actorId,
    amountOf: (members) => groupLedger(members).guestPayable + flow(members.flatMap((m) => m.transactions), "GUEST"),
  });
  await forwardToHost(bookingId, actorId, "BALANCE");
}

/** Gọi sau khi đổi trạng thái booking. Lỗi ghi tiền không làm hỏng thao tác đã xong. */
export async function autoMoney(bookingId: string, actorId: string, action: "CONFIRM" | "CHECK_IN" | "CHECK_OUT" | "CANCEL") {
  try {
    if (action === "CONFIRM") await forwardToHost(bookingId, actorId, "DEPOSIT"); // cọc lúc giữ phòng
    if (action === "CHECK_IN") await recordCheckIn(bookingId, actorId);
  } catch (e) {
    console.error("autoMoney", e);
  }
}

// ───────── Sửa / xoá giao dịch ─────────
/** Giao dịch đã xác nhận chỉ bên xác nhận (hoặc CTV với homestay ngoài) được sửa/xoá; chưa xác nhận thì cả hai bên. */
export function canChangeTx(t: { status: string; payerRole: PayerRole; receiverRole: ReceiverRole }, viewer: PartyRole, external: boolean) {
  return t.status !== "CONFIRMED" || external || confirmerRole(t) === viewer;
}

async function mustChange(userId: string, txId: string) {
  const tx = await prisma.transaction.findUnique({ where: { id: txId } });
  if (!tx) throw new FinanceError("Không tìm thấy giao dịch");
  const l = await mustParty(userId, tx.bookingId);
  if (!canChangeTx(tx, l.role, l.external)) throw new FinanceError("Giao dịch đã xác nhận: chỉ bên xác nhận mới sửa hoặc xoá được");
  const ids = (await groupMembers(userId, l.booking)).map((m) => m.id);
  return { ...l, tx, ids, same: tx.groupTxId ? { groupTxId: tx.groupTxId } : { id: tx.id } };
}

export async function updateTransaction(userId: string, txId: string, value: number) {
  const { booking, role, external, tx, ids } = await mustChange(userId, txId);
  const amount = money(value, "Số tiền", 1);
  const confirmer = confirmerRole(tx)!;
  const confirmed = external || confirmer === role; // bên kia sửa thì phải được xác nhận lại
  const status = confirmed ? ("CONFIRMED" as const) : ("PENDING_CONFIRM" as const);
  await prisma.$transaction(async (db) => {
    const members = await lockMembers(db, ids);
    const old = members.flatMap((m) => m.transactions).filter((t) => (tx.groupTxId ? t.groupTxId === tx.groupTxId : t.id === tx.id));
    if (!old.length || old.some((t) => !canChangeTx(t, role, external))) throw new FinanceError("Giao dịch vừa thay đổi, tải lại trang");
    const gone = new Set(old.map((t) => t.id));
    const rest = members.map((m) => ({ ...m, transactions: m.transactions.filter((t) => !gone.has(t.id)) }));
    const parts = splitAmong(rest, { payer: tx.payerRole, receiver: tx.receiverRole }, amount);
    const groupTxId = parts.length > 1 ? (tx.groupTxId ?? randomUUID()) : null;
    const data = (n: number) => ({ amount: n, groupTxId, status, confirmedAt: confirmed ? new Date() : null });
    for (const t of old) {
      const part = parts.find((p) => p.id === t.bookingId);
      if (part) await db.transaction.update({ where: { id: t.id }, data: data(part.amount) });
      else await db.transaction.delete({ where: { id: t.id } });
    }
    for (const p of parts.filter((p) => !old.some((t) => t.bookingId === p.id))) {
      await db.transaction.create({ data: { ...data(p.amount), bookingId: p.id, payerRole: tx.payerRole, receiverRole: tx.receiverRole, txType: tx.txType, billImageUrl: tx.billImageUrl, createdAt: tx.createdAt } });
    }
    const before = old.reduce((s, t) => s + Number(t.amount), 0);
    await postSystemMessage(db, booking.id, `Đã sửa giao dịch ${ROUTE[`${tx.payerRole}>${tx.receiverRole}` as Direction]}: ${formatVnd(before)} → ${formatVnd(amount)}.`);
  }, { timeout: 15_000 });
  if (!confirmed) await notifyUsers([confirmer === "HOST" ? booking.hostId : booking.brokerId], `Giao dịch ${formatVnd(amount)} vừa sửa, chờ bạn xác nhận — booking ${booking.bookingCode}`, `/${confirmer === "HOST" ? "host" : "broker"}/bookings/${booking.id}`);
  return booking.id;
}

export async function deleteTransaction(userId: string, txId: string) {
  const { booking, role, tx, same } = await mustChange(userId, txId);
  const amount = Number((await prisma.transaction.aggregate({ where: same, _sum: { amount: true } }))._sum.amount);
  // đã xác nhận trong lúc chờ thì không xoá nhầm
  const r = await prisma.transaction.deleteMany({ where: { ...same, status: tx.status } });
  if (r.count === 0) throw new FinanceError("Giao dịch vừa thay đổi, tải lại trang");
  await postSystemMessage(prisma, booking.id, `${role === "HOST" ? "Chủ nhà" : "CTV"} đã xoá giao dịch ${ROUTE[`${tx.payerRole}>${tx.receiverRole}` as Direction]} ${formatVnd(amount)}.`);
  return booking.id;
}

/** Bên xác nhận (nhận tiền; hoặc bên trả tiền nếu là hoàn tiền cho khách) duyệt hoặc từ chối giao dịch đang chờ. */
export async function decideTransaction(userId: string, txId: string, decision: "CONFIRM" | "REJECT") {
  const tx = await prisma.transaction.findUnique({ where: { id: txId }, include: { booking: { select: { id: true, hostId: true, brokerId: true, bookingCode: true } } } });
  if (!tx) throw new FinanceError("Không tìm thấy giao dịch");
  const role = confirmerRole(tx);
  const confirmerUserId = role === "HOST" ? tx.booking.hostId : role === "BROKER" ? tx.booking.brokerId : null;
  if (!confirmerUserId || confirmerUserId !== userId) {
    throw new FinanceError(tx.receiverRole === "GUEST" ? "Chỉ bên chi tiền hoàn mới được xác nhận giao dịch này" : "Chỉ bên nhận tiền mới được duyệt giao dịch");
  }

  // Một lần thu của booking nhiều căn: duyệt / từ chối mọi dòng cùng lúc
  const same = tx.groupTxId ? { groupTxId: tx.groupTxId } : { id: txId };
  const amount = tx.groupTxId ? Number((await prisma.transaction.aggregate({ where: same, _sum: { amount: true } }))._sum.amount) : Number(tx.amount);
  const r = await prisma.transaction.updateMany({
    where: { ...same, status: "PENDING_CONFIRM" }, // nguyên tử: chỉ 1 người quyết định thành công
    data: { status: decision === "CONFIRM" ? "CONFIRMED" : "REJECTED", confirmedAt: decision === "CONFIRM" ? new Date() : null },
  });
  if (r.count === 0) throw new FinanceError("Giao dịch đã được xử lý");
  await postSystemMessage(prisma, tx.booking.id, decision === "CONFIRM"
    ? `Đã xác nhận giao dịch ${formatVnd(amount)}.`
    : `Đã từ chối giao dịch ${formatVnd(amount)}.`);
  await emitToUsers([tx.booking.hostId, tx.booking.brokerId], "chat:update", { bookingId: tx.booking.id });
  // Báo cho bên còn lại: với hoàn tiền cho khách thì là bên không phải người xác nhận
  const other = tx.receiverRole === "GUEST"
    ? (role === "HOST" ? tx.booking.brokerId : tx.booking.hostId)
    : tx.payerRole === "HOST" ? tx.booking.hostId : tx.payerRole === "BROKER" ? tx.booking.brokerId : null;
  await notifyUsers([other], `Giao dịch ${formatVnd(amount)} booking ${tx.booking.bookingCode} đã ${decision === "CONFIRM" ? "được xác nhận" : "bị từ chối"}`);
  if (decision === "CONFIRM" && tx.payerRole === "GUEST" && tx.receiverRole === "BROKER") await forwardToHost(tx.booking.id, userId, tx.txType).catch((e) => console.error("forwardToHost", e));
  return tx.booking.id;
}

/** Các dòng booking của cùng một booking nhiều căn mà người dùng là một bên (booking thường: chính nó). */
export async function groupMembers(userId: string, b: { id: string; groupId: string | null }) {
  return prisma.booking.findMany({
    where: { ...(b.groupId ? { groupId: b.groupId } : { id: b.id }), OR: [{ hostId: userId }, { brokerId: userId }] },
    include: {
      property: { select: { name: true } }, rooms: { include: { room: { select: { name: true } } } },
      addons: { orderBy: { id: "asc" } }, transactions: { orderBy: { createdAt: "asc" } },
    },
    orderBy: { bookingCode: "asc" },
  });
}

/** Sổ chung của cả booking: cộng tiền mọi căn (các căn cùng chủ, cùng CTV). Căn đã huỷ không tính tiền phòng. */
export function groupLedger(list: (LedgerBooking & { extraFees: unknown })[]) {
  const alive = list.filter((m) => m.status !== "CANCELLED");
  const money = alive.length ? alive : list;
  const total = (k: "guestTotalPrice" | "hostNetPrice" | "extraFees") => money.reduce((s, m) => s + Number(m[k]), 0);
  return bookingLedger({
    ...money[0], guestTotalPrice: total("guestTotalPrice"), hostNetPrice: total("hostNetPrice"), extraFees: total("extraFees"),
    addons: money.flatMap((m) => m.addons), transactions: list.flatMap((m) => m.transactions),
  });
}

export type FinanceDb = Prisma.TransactionClient;
