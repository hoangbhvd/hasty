import { prisma } from "@/lib/db";
import { Collapse } from "@/components/collapse";
import { defaultRentalLabel, isSolo } from "@/lib/rental-label";
import { RentalLabelForm } from "@/components/rental-label-form";
import { parseVoucherConfig } from "@/lib/voucher-config";
import { differingNights } from "@/lib/voucher";
import { isVoucherExpired } from "@/lib/voucher-link";
import { VoucherLinkPanel } from "@/components/voucher-link-panel";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBookingForParty, groupLedger, groupMembers, directionsFor, canChangeTx, type PartyRole } from "@/lib/booking-finance";
import { BookingActions, GroupActions } from "@/components/booking-actions";
import { Badge, BOOKING_TONE, type BadgeTone } from "@/components/ui/badge";
import { STATUS_LABEL } from "@/components/booking-list";
import { AddonForm, DeleteAddonButton, ExtraFeeForm, TransactionForm, TxDecision, TxEdit } from "@/components/booking-finance-forms";
import { formatDateTimeVi, formatDateVi, formatVnd, guestsText } from "@/lib/format";
import { r2Configured } from "@/lib/r2";
import { confirmerRole } from "@/lib/tx-roles";
import { openBookingChatAction } from "@/app/(app)/chat-actions";
import { pendingNetCard } from "@/lib/net-negotiation";
import { BookingEditButton } from "@/components/booking-edit-form";
import { NetResponseButtons, ProposeNetForm } from "@/components/net-price-ui";

const TYPE_LABEL = { DEPOSIT: "Cọc", BALANCE: "Thanh toán", COMMISSION_SETTLEMENT: "Quyết toán hoa hồng", REFUND: "Hoàn tiền" } as const;
const DIR_LABEL = {
  "GUEST>BROKER": "Khách → CTV", "GUEST>HOST": "Khách → Chủ nhà", "BROKER>HOST": "CTV → Chủ nhà", "HOST>BROKER": "Chủ nhà → CTV",
  "HOST>GUEST": "Chủ nhà → Khách (hoàn tiền)", "BROKER>GUEST": "CTV → Khách (hoàn tiền)",
} as const;
const TX_TONE: Record<string, BadgeTone> = { PENDING_CONFIRM: "holding", CONFIRMED: "confirmed", REJECTED: "cancelled" };
const TX_LABEL: Record<string, string> = { PENDING_CONFIRM: "Chờ xác nhận", CONFIRMED: "Đã xác nhận", REJECTED: "Bị từ chối" };

function Row({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3 py-1">
      <dt>{k}</dt>
      <dd className={`money-num text-right ${strong ? "font-extrabold" : "font-semibold"}`}>{v}</dd>
    </div>
  );
}

export async function BookingDetail({ userId, bookingId, viewer }: { userId: string; bookingId: string; viewer: PartyRole }) {
  if (!/^[0-9a-f-]{36}$/.test(bookingId)) notFound();
  const loaded = await getBookingForParty(userId, bookingId);
  // Mỗi vai trò chỉ xem booking của mình qua đúng màn hình của vai trò đó
  if (!loaded || loaded.role !== viewer) notFound();
  const { booking: b, external } = loaded;
  // Booking nhiều căn: mọi căn cùng một booking; tiền, dịch vụ, giao dịch hiển thị chung
  const members0 = await groupMembers(userId, b);
  const siblings = members0.filter((m) => m.id !== b.id);
  const multi = siblings.length > 0;
  const alive = members0.filter((m) => m.status !== "CANCELLED");
  const live = alive.length ? alive : members0;
  const primary = live[0]; // nơi ghi phụ thu, dịch vụ mới
  const l = groupLedger(members0);
  const sumOf = (k: "guestTotalPrice" | "hostNetPrice" | "extraFees") => live.reduce((t, m) => t + Number(m[k]), 0);
  const addons = live.flatMap((m) => m.addons);
  // các dòng chia từ cùng một lần thu gộp lại làm một
  const txs = [...members0.flatMap((m) => m.transactions).reduce((map, t) => {
    const k = t.groupTxId ?? t.id, cur = map.get(k);
    return map.set(k, cur ? { ...cur, amount: cur.amount + Number(t.amount) } : { ...t, amount: Number(t.amount) });
  }, new Map<string, Omit<(typeof members0)[number]["transactions"][number], "amount"> & { amount: number }>()).values()]
    .sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime());

  const facility = b.property.facilityId ? await prisma.facility.findUnique({ where: { id: b.property.facilityId }, select: { name: true, _count: { select: { properties: true } } } }) : null;
  const solo = isSolo(facility);
  const isCreator = (b.brokerId ?? b.hostId ?? userId) === userId;
  // Người tạo đơn ghép gửi khách MỘT phiếu chung; các bên khác chỉ thấy phiếu của riêng booking mình
  const groupVoucher = isCreator && siblings.length > 0 && !!b.groupVoucherToken;
  const shown = multi ? live : [primary];
  const rentalFallback = defaultRentalLabel(shown.map((m) => ({ ...m, property: { name: m.property.name, solo } })));
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const voucherUrl = `${base}/voucher/${groupVoucher ? b.groupVoucherToken : b.voucherToken}`;
  const canExtra = ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT"].includes(b.status) && (viewer === "HOST" || external);
  const hasBoth = !!b.hostId && !!b.brokerId;
  const negotiable = hasBoth && !external && ["HOLDING", "CONFIRMED", "CHECKED_IN"].includes(b.status);
  const netCard = negotiable ? await pendingNetCard(b.id) : null;
  const dirs = directionsFor(!!b.hostId, !!b.brokerId, external).map((d) => ({ value: d, label: DIR_LABEL[d] }));
  const types = (Object.keys(TYPE_LABEL) as (keyof typeof TYPE_LABEL)[]).map((t) => ({ value: t, label: TYPE_LABEL[t] }));
  const canEdit = (b.brokerId ?? b.hostId) === userId && !["CANCELLED", "CHECKED_OUT"].includes(b.status);
  // quay lại Lịch đúng tháng check-in (chủ nhà: đúng cơ sở của booking)
  const month = b.checkIn.toISOString().slice(0, 7);
  const backHref = viewer === "HOST" ? `/host/calendar?${new URLSearchParams({ ...(b.property.facilityId && { facility: b.property.facilityId }), month })}` : `/broker/calendar?month=${month}`;
  const rawNightly = live.map((m) => (Array.isArray(m.nightlyPrices) ? (m.nightlyPrices as { date: string; amount: number }[]) : null));
  const allNightly = rawNightly.every((n) => n) ? rawNightly[0]!.map((n, i) => ({ date: n.date, amount: rawNightly.reduce((t, r) => t + (r![i]?.amount ?? 0), 0) })) : null;
  const nightly = differingNights(Math.round((b.checkOut.getTime() - b.checkIn.getTime()) / 86_400_000), allNightly)
    .map((n) => {
      const d = new Date(n.date);
      return { ...n, label: `${["CN", "T2", "T3", "T4", "T5", "T6", "T7"][d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}` };
    });
  const stayBase = parseVoucherConfig(b.property.facility?.voucherConfig).stay_times;
  const stay = { checkin_time: b.checkInTime ?? stayBase.checkin_time, checkout_time: b.checkOutTime ?? stayBase.checkout_time };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href={backHref} className="text-sm text-muted-foreground">← Quay lại</Link>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <h1 className="text-2xl font-bold">{b.guestName}</h1>
          <Badge tone={BOOKING_TONE[b.status]}>{STATUS_LABEL[b.status]}</Badge>
        </div>
        <p className="font-mono text-sm text-muted-foreground">{b.bookingCode}</p>
      </div>

      <section className="space-y-2 rounded border border-black bg-white p-4 shadow-brutal-sm md:brutal-card">
        <h2 className="font-bold">Phiếu xác nhận gửi khách{groupVoucher ? " (cả booking)" : ""}</h2>
        <VoucherLinkPanel bookingId={b.id} url={voucherUrl} expiresAt={b.voucherExpiresAt?.toISOString() ?? null} expired={isVoucherExpired(b.voucherExpiresAt)} guestName={b.guestName} propertyName={facility?.name ?? b.property.name} code={b.bookingCode} />
        {isCreator && <Collapse title="Sửa hình thức thuê trên phiếu"><RentalLabelForm bookingId={b.id} value={(groupVoucher ? b.groupRentalLabel : b.rentalLabel) ?? ""} fallback={rentalFallback} /></Collapse>}
      </section>

      <section className="space-y-2 rounded border border-black bg-white p-4 shadow-brutal-sm md:brutal-card">
        <dl className="text-sm">
          <Row k="Cơ sở" v={facility?.name ?? b.property.name} />
          <Row k="Thuê" v={rentalFallback} />
          <Row k="Nhận → trả phòng" v={`${stay.checkin_time} ${formatDateVi(b.checkIn)} → ${stay.checkout_time} ${formatDateVi(b.checkOut)}`} />
          <Row k="Số khách" v={guestsText(b.guestCount, b.childCount)} />
          {b.guestPhone && <Row k="SĐT khách" v={b.guestPhone} />}
          {viewer === "HOST" && b.broker && <Row k="CTV" v={`${b.broker.fullName} ${b.broker.phone ?? ""}`} />}
          {viewer === "BROKER" && b.host && <Row k="Chủ nhà" v={`${b.host.fullName} ${b.host.phone ?? ""}`} />}
          {b.holdExpiresAt && b.status === "HOLDING" && <Row k="Giữ đến" v={formatDateTimeVi(b.holdExpiresAt)} />}
          {b.guestNote && <Row k="Ghi chú" v={b.guestNote} />}
        </dl>
        <div className="flex flex-wrap items-center gap-2">
          {multi ? <GroupActions id={b.id} statuses={members0.map((m) => m.status)} /> : <BookingActions id={b.id} status={b.status} />}
          {canEdit && <BookingEditButton bookingId={b.id} init={{ guestName: b.guestName, guestPhone: b.guestPhone ?? "", guestCount: b.guestCount, childCount: b.childCount, guestNote: b.guestNote ?? "", manualRoomInfo: b.manualRoomInfo ?? "", external, checkInTime: stay.checkin_time, checkOutTime: stay.checkout_time, price: { checkIn: b.checkIn.toISOString().slice(0, 10), checkOut: b.checkOut.toISOString().slice(0, 10), total: sumOf("guestTotalPrice"), hostNet: sumOf("hostNetPrice"), nightly: allNightly ? allNightly.map((n) => n.amount) : null, asBroker: b.brokerId === userId } }} />}
          {hasBoth && (
            <form action={openBookingChatAction.bind(null, b.id, viewer)}>
              <button type="submit" className="brutal-btn inline-flex h-9 items-center bg-white px-3 text-sm text-black">💬 Chat về booking</button>
            </form>
          )}
        </div>
      </section>

      {multi && (
        <Collapse title={`Từng căn (${members0.length})`} hint="Giá từng căn; huỷ riêng một căn ở đây">
          <ul className="divide-y divide-black/20 text-sm">
            {members0.map((m) => (
              <li key={m.id} className="space-y-2 py-2">
                <div><b>{m.property.name}</b> · {m.rooms.map((r) => r.room.name).join(", ") || "Nguyên căn"} — {STATUS_LABEL[m.status]} · {formatVnd(m.guestTotalPrice)}</div>
                <BookingActions id={m.id} status={m.status} />
              </li>
            ))}
          </ul>
        </Collapse>
      )}

      <section className="space-y-2 rounded border border-black bg-white p-4 shadow-brutal-sm md:brutal-card">
        <h2 className="font-bold">Tài chính</h2>
        <dl className="divide-y divide-black/20 text-sm">
          <Row k="Tổng khách phải trả" v={formatVnd(l.guestPayable)} strong />
          <Row k="Đã thanh toán" v={formatVnd(l.guestPaid)} />
          <Row k="Còn phải trả lúc check-in" v={formatVnd(Math.max(l.guestRemaining, 0))} strong />
        </dl>
        <Collapse title="Xem chi tiết tiền" hint="Tiền phòng, phụ thu, công nợ">
        <dl className="divide-y divide-black/20 text-sm">
          <Row k="Tiền phòng (khách trả)" v={formatVnd(sumOf("guestTotalPrice"))} />
          {nightly.map((n) => <Row key={n.date} k={`  ${n.label}`} v={formatVnd(n.amount)} />)}
          {l.addonsGuest > 0 && <Row k="Dịch vụ đi kèm" v={formatVnd(l.addonsGuest)} />}
          {sumOf("extraFees") > 0 && <Row k="Phụ thu" v={formatVnd(sumOf("extraFees"))} />}
          <Row k="Tổng khách phải trả" v={formatVnd(l.guestPayable)} strong />
          <Row k="Khách đã thanh toán (đã trừ hoàn tiền)" v={formatVnd(l.guestPaid)} />
          {l.guestRefunded > 0 && <Row k="  Đã hoàn lại cho khách" v={formatVnd(l.guestRefunded)} />}
          <Row k="Khách còn phải trả lúc check-in" v={formatVnd(Math.max(l.guestRemaining, 0))} strong />
        </dl>
        {(hasBoth || viewer === "BROKER") && (
          <dl className="divide-y divide-black/20 border-t border-black pt-2 text-sm">
            {viewer === "HOST" ? (
              <>
                <Row k="Chủ nhận (Net + dịch vụ + phụ thu)" v={formatVnd(l.hostEntitled)} />
                <Row k="Chủ đã nhận thực tế" v={formatVnd(l.hostCash)} />
              </>
            ) : (
              <>
                <Row k="Giá Net" v={formatVnd(sumOf("hostNetPrice"))} />
                <Row k="Hoa hồng của bạn" v={formatVnd(l.commission)} strong />
                <Row k="  Đã nhận" v={formatVnd(l.commissionRealized)} />
                <Row k="  Chờ nhận" v={formatVnd(l.commissionPending)} />
                {external && <>
                  <Row k="Đã gửi chủ nhà" v={formatVnd(l.hostCash)} />
                  <Row k="Còn phải gửi chủ nhà" v={formatVnd(Math.max(l.hostEntitled - l.hostCash, 0))} />
                </>}
              </>
            )}
            {hasBoth && (
              <>
                <Row k="Khách nợ chủ nhà (chưa thanh toán)" v={formatVnd(l.guestOwesHost)} strong={l.guestOwesHost > 0} />
                <Row k="CTV nợ chủ nhà (tiền khách đưa CTV − hoa hồng)" v={formatVnd(l.brokerOwesHost)} strong={l.brokerOwesHost > 0} />
                {l.hostOwesBroker > 0 && <Row k="Chủ nhà nợ CTV (đang giữ hoa hồng)" v={formatVnd(l.hostOwesBroker)} strong />}
                <p className="pt-1 text-xs text-muted-foreground">
                  {l.guestOwesHost === 0 && l.brokerOwesHost === 0 && l.hostOwesBroker === 0
                    ? "Đã cân bằng, không có công nợ."
                    : viewer === "HOST"
                      ? "Khách chưa trả thì là khách nợ chủ; CTV chỉ nợ khi giữ tiền khách đã trả vượt phần hoa hồng của mình."
                      : "Bạn chỉ nợ chủ nhà khi đang giữ tiền khách vượt phần hoa hồng của bạn."}
                </p>
              </>
            )}
          </dl>
        )}
        </Collapse>
      </section>

      {negotiable && (
        <Collapse title="Đổi giá Net" hint={multi ? `Riêng ${b.property.name}` : "Đề xuất hoặc phản hồi giá"} open={!!netCard}>
          {netCard ? (
            <div className="space-y-1 text-sm">
              <p>{netCard.meta.proposedBy === "BROKER" ? "CTV đề xuất" : "Chủ nhà đề xuất giá chốt"}: <span className="money-num text-muted-foreground line-through">{formatVnd(netCard.meta.old_net_price)}</span> → <b className="money-num">{formatVnd(netCard.meta.proposed_net_price)}</b></p>
              {netCard.meta.reason && <p className="text-muted-foreground">“{netCard.meta.reason}”</p>}
              <NetResponseButtons messageId={netCard.id} bookingId={b.id} meta={netCard.meta} role={viewer} />
              {viewer === (netCard.meta.proposedBy === "BROKER" ? "BROKER" : "HOST") && <p className="text-xs text-muted-foreground">Đang chờ bên kia phản hồi (thông báo đã gửi, xem trong chat booking).</p>}
            </div>
          ) : viewer === "BROKER" ? (
            <ProposeNetForm bookingId={b.id} current={Number(b.hostNetPrice)} max={Number(b.guestTotalPrice)} />
          ) : <p className="text-sm text-muted-foreground">Chưa có đề xuất sửa giá Net. CTV có thể đề xuất; bạn sẽ nhận thông báo và phản hồi tại đây hoặc trong chat.</p>}
          </Collapse>
      )}

        <Collapse title="Dịch vụ đi kèm" hint={addons.length ? `${addons.length} dịch vụ` : "Chưa có"}>
        {addons.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có dịch vụ.</p> : (
          <ul className="divide-y divide-black rounded border border-black bg-white">
            {addons.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <div className="font-medium">{a.serviceName} × {a.quantity}</div>
                  <div className="money-num text-muted-foreground">Bán {formatVnd(a.guestPrice)} · Net {formatVnd(a.netPrice)}</div>
                </div>
                {b.status !== "CANCELLED" && <DeleteAddonButton bookingId={a.bookingId} addonId={a.id} />}
              </li>
            ))}
          </ul>
        )}
        {primary.status !== "CANCELLED" && <AddonForm bookingId={primary.id} />}
        </Collapse>

      {canExtra && (
        <Collapse title="Phụ thu khi trả phòng" hint={sumOf("extraFees") > 0 ? formatVnd(sumOf("extraFees")) : "Chưa có"}>
          <ExtraFeeForm bookingId={primary.id} current={Number(primary.extraFees)} />
          </Collapse>
      )}

        <Collapse title="Thu tiền, cọc" hint={txs.length ? `${txs.length} lần thu` : multi ? "Thu một lần cho cả booking" : "Ghi nhận tiền khách trả"} open={txs.some((t) => t.status === "PENDING_CONFIRM")}>
        {txs.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có giao dịch.</p> : (
          <ul className="divide-y divide-black rounded border border-black bg-white">
            {txs.map((t) => {
              const dir = `${t.payerRole}>${t.receiverRole}` as keyof typeof DIR_LABEL;
              const mine = t.status === "PENDING_CONFIRM" && confirmerRole(t) === viewer; // hoàn tiền cho khách: bên TRẢ xác nhận
              return (
                <li key={t.id} className="space-y-2 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium">{TYPE_LABEL[t.txType]} · {DIR_LABEL[dir]}</div>
                    <Badge tone={TX_TONE[t.status]}>{TX_LABEL[t.status]}</Badge>
                  </div>
                  <div className="money-num text-base font-bold">{formatVnd(t.amount)}</div>
                  <div className="text-xs text-muted-foreground">{formatDateTimeVi(t.createdAt)}</div>
                  {t.billImageUrl && (
                    <a href={t.billImageUrl} target="_blank" rel="noopener noreferrer" className="inline-block underline">Xem ảnh bill</a>
                  )}
                  {mine && <TxDecision bookingId={b.id} txId={t.id} />}
                  {canChangeTx(t, viewer, external) && <TxEdit bookingId={b.id} txId={t.id} amount={t.amount} />}
                </li>
              );
            })}
          </ul>
        )}
        {b.brokerId && <p className="text-xs text-muted-foreground">Tự ghi: khách đưa tiền cho CTV thì phần vượt hoa hồng được ghi “CTV → Chủ nhà”; khi check-in, phần khách còn nợ được ghi “Khách → CTV” và “CTV → Chủ nhà”. Số không đúng thì bấm Sửa / xoá.</p>}
        <TransactionForm bookingId={primary.id} directions={dirs} types={types} r2Ready={r2Configured()} />
        </Collapse>
    </div>
  );
}
