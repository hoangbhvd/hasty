"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { createTransaction } from "@/lib/booking-finance";
import { BookingError, createGroupBooking, editBooking, markCleaned, transitionBooking, transitionGroup, type Transition } from "@/lib/bookings";
import { accessOnProperty } from "@/lib/staff";
import { prisma } from "@/lib/db";
import { cancelBookingJobs, scheduleCheckinReminder, scheduleHoldExpiry } from "@/lib/queue";
import { notifyUsers } from "@/lib/notify";
import { emitToUsers } from "@/lib/realtime";
import { normalizePhone } from "@/lib/phone";
import { parseDateOnly } from "@/lib/format";
import { TIME } from "@/lib/voucher-config";
import { optMoney, optPhone, optText } from "@/lib/validators";
import type { FormState } from "@/app/(auth)/actions";

const groupSchema = z.object({
  as: z.enum(["HOST", "BROKER"]),
  mode: z.enum(["HOLD", "CONFIRM"]),
  items: z.array(z.object({
    propertyId: z.uuid(),
    bookingType: z.enum(["WHOLE_UNIT", "ROOMS"]),
    roomIds: z.array(z.uuid()),
    guestTotalPrice: z.number().int().min(0).optional(),
    hostNetPrice: z.number().int().min(0).optional(),
    nightlyPrices: z.array(z.number().int().min(0)).max(60).optional(),
  })).min(1, "Chọn ít nhất một căn hoặc phòng").max(20),
  checkIn: z.string(),
  checkOut: z.string(),
  guestName: z.string().trim().min(2, "Nhập tên khách").max(100),
  guestPhone: optPhone,
  guestCount: z.coerce.number().int().min(1, "Số người lớn tối thiểu 1").max(100),
  childCount: z.coerce.number().int().min(0, "Số trẻ em không hợp lệ").max(100).catch(0),
  guestNote: optText,
  checkInTime: z.string().regex(TIME, "Giờ nhận phòng không hợp lệ").optional().catch(undefined),
  checkOutTime: z.string().regex(TIME, "Giờ trả phòng không hợp lệ").optional().catch(undefined),
  /** Khách đã cọc cho chính người tạo booking */
  deposit: optMoney,
});

/** Booking ghép nhiều căn cho một khách. */
export async function createGroupBookingAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  let items: unknown;
  try { items = JSON.parse(String(fd.get("items") ?? "[]")); } catch { return { error: "Dữ liệu chọn phòng không hợp lệ" }; }
  const parsed = groupSchema.safeParse({ ...Object.fromEntries(fd.entries()), items });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  if (v.as === "HOST" && !user.isHost) return { error: "Tài khoản chưa bật chế độ Chủ nhà" };
  if (v.as === "BROKER" && !user.isBroker) return { error: "Tài khoản chưa bật chế độ CTV" };
  const checkIn = parseDateOnly(v.checkIn);
  const checkOut = parseDateOnly(v.checkOut);
  if (!checkIn || !checkOut) return { error: "Ngày không hợp lệ" };
  const prices = v.items.map((it) => it.guestTotalPrice);
  if (v.deposit && prices.every((p) => p !== undefined) && v.deposit > prices.reduce((s, p) => s + p!, 0)) return { error: "Tiền cọc lớn hơn tổng tiền booking" };

  let bookings;
  try {
    bookings = await createGroupBooking(v.items.map((it) => ({
      ...it, actorId: user.id, as: v.as, mode: v.mode, checkIn, checkOut, guestName: v.guestName,
      guestPhone: v.guestPhone ? (normalizePhone(v.guestPhone) ?? v.guestPhone) : undefined,
      guestCount: v.guestCount, childCount: v.childCount, guestNote: v.guestNote, checkInTime: v.checkInTime, checkOutTime: v.checkOutTime,
    })));
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    console.error(e);
    return { error: "Không tạo được booking, thử lại" };
  }

  // Tiền cọc là một giao dịch "khách trả cho tôi" bình thường, xem ở mục Thu tiền, cọc
  let depositFailed = false;
  if (v.deposit) {
    try {
      await createTransaction(user.id, bookings[0].id, { direction: v.as === "HOST" ? "GUEST>HOST" : "GUEST>BROKER", txType: "DEPOSIT", amount: v.deposit });
    } catch (e) {
      console.error(e);
      depositFailed = true; // booking đã tạo: không tạo lại, báo để ghi cọc tay
    }
  }

  for (const b of bookings) {
    if (b.status === "HOLDING" && b.holdExpiresAt) await scheduleHoldExpiry(b.id, b.holdExpiresAt);
    if (b.status === "CONFIRMED") await scheduleCheckinReminder(b.id, b.checkIn);
    const access = v.as === "BROKER" && b.status === "CONFIRMED" ? await accessOnProperty(user.id, b.propertyId) : null;
    if (access?.role === "CO_HOST") {
      // Co-host chốt ngay không qua chủ duyệt → báo chủ nhà
      const prop = await prisma.property.findUnique({ where: { id: b.propertyId }, select: { name: true } });
      await notifyUsers([b.hostId], `Co-host ${user.fullName} vừa chốt đơn mới tại ${prop?.name ?? "căn"} ngày ${v.checkIn} - ${v.checkOut}`, `/host/bookings/${b.id}`);
    } else {
      await notifyUsers([b.hostId === user.id ? null : b.hostId], `Booking mới ${b.bookingCode} — ${b.guestName}${bookings.length > 1 ? ` (${bookings.length} căn)` : ""}`, `/host/bookings/${b.id}`);
    }
    await emitToUsers([b.hostId, b.brokerId], "booking:update", { bookingId: b.id, propertyId: b.propertyId });
  }
  revalidatePath("/host/calendar");
  revalidatePath("/broker/bookings");
  redirect(`/${v.as === "HOST" ? "host" : "broker"}/bookings/${bookings[0].id}${depositFailed ? "?coc=loi" : ""}`);
}

export async function transitionAction(bookingId: string, action: Transition): Promise<{ error?: string }> {
  const user = await requireUser();
  if (!z.uuid().safeParse(bookingId).success) return { error: "Booking không hợp lệ" };
  try {
    const b = await transitionBooking(user.id, bookingId, action);
    if (action === "CANCEL") await cancelBookingJobs(b.id);
    const LABEL = { CONFIRM: "đã được xác nhận", CHECK_IN: "khách đã check-in", CHECK_OUT: "khách đã check-out", CANCEL: "đã bị huỷ" } as const;
    await notifyUsers([b.hostId, b.brokerId].filter((x) => x !== user.id), `Booking ${b.bookingCode} ${LABEL[action]}`, `/${b.hostId === user.id ? "broker" : "host"}/bookings/${b.id}`);
    await emitToUsers([b.hostId, b.brokerId], "booking:update", { bookingId: b.id, propertyId: b.propertyId });
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    console.error(e);
    return { error: "Không thực hiện được, thử lại" };
  }
  revalidatePath("/host/calendar");
  revalidatePath("/broker/bookings");
  revalidatePath("/broker/availability");
  return {};
}

/** Thao tác một lần cho cả đơn ghép. */
export async function transitionGroupAction(bookingId: string, action: Transition): Promise<{ error?: string }> {
  const user = await requireUser();
  if (!z.uuid().safeParse(bookingId).success) return { error: "Booking không hợp lệ" };
  try {
    const list = await transitionGroup(user.id, bookingId, action);
    const LABEL = { CONFIRM: "đã được xác nhận", CHECK_IN: "khách đã check-in", CHECK_OUT: "khách đã check-out", CANCEL: "đã bị huỷ" } as const;
    for (const b of list) {
      if (action === "CANCEL") await cancelBookingJobs(b.id);
      await notifyUsers([b.hostId, b.brokerId].filter((x) => x !== user.id), `Booking ${b.bookingCode} (đơn ghép) ${LABEL[action]}`, `/${b.hostId === user.id ? "broker" : "host"}/bookings/${b.id}`);
      await emitToUsers([b.hostId, b.brokerId], "booking:update", { bookingId: b.id, propertyId: b.propertyId });
      revalidatePath(`/host/bookings/${b.id}`);
      revalidatePath(`/broker/bookings/${b.id}`);
    }
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    console.error(e);
    return { error: "Không thực hiện được, thử lại" };
  }
  revalidatePath("/host/calendar");
  revalidatePath("/broker/bookings");
  revalidatePath("/broker/availability");
  return {};
}

/** Quản gia / Co-host / chủ nhà: đánh dấu đã dọn phòng sau check-out. */
export async function markCleanedAction(bookingId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  if (!z.uuid().safeParse(bookingId).success) return { error: "Booking không hợp lệ" };
  try {
    const b = await markCleaned(user.id, bookingId);
    await notifyUsers([b.hostId].filter((x) => x && x !== user.id), `Đã dọn phòng booking ${b.bookingCode}`, `/host/bookings/${b.id}`);
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    console.error(e);
    return { error: "Không thực hiện được, thử lại" };
  }
  revalidatePath("/broker/availability");
  return {};
}

const editSchema = z.object({
  guestName: z.string().trim().min(2, "Nhập tên khách").max(100),
  guestPhone: optPhone,
  guestCount: z.coerce.number().int().min(1, "Số người lớn tối thiểu 1").max(100),
  childCount: z.coerce.number().int().min(0, "Số trẻ em không hợp lệ").max(100).catch(0),
  guestNote: optText,
  manualRoomInfo: optText,
  checkInTime: z.string().regex(TIME, "Giờ nhận phòng không hợp lệ").optional().catch(undefined),
  checkOutTime: z.string().regex(TIME, "Giờ trả phòng không hợp lệ").optional().catch(undefined),
  guestTotalPrice: optMoney,
  hostNetPrice: optMoney,
  nightlyPrices: z.string().optional().transform((s) => (s ? s.split(",").map((x) => Number(x)) : undefined)),
});

/** Người tạo sửa thông tin khách / ghi chú của booking. */
export async function editBookingAction(bookingId: string, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!z.uuid().safeParse(bookingId).success) return { error: "Booking không hợp lệ" };
  const parsed = editSchema.safeParse(Object.fromEntries(fd.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  try {
    const b = await editBooking(user.id, bookingId, {
      guestName: v.guestName, guestCount: v.guestCount, childCount: v.childCount, guestNote: v.guestNote, manualRoomInfo: v.manualRoomInfo,
      guestTotalPrice: v.guestTotalPrice, hostNetPrice: v.hostNetPrice, nightlyPrices: v.nightlyPrices, checkInTime: v.checkInTime, checkOutTime: v.checkOutTime,
      guestPhone: v.guestPhone ? (normalizePhone(v.guestPhone) ?? v.guestPhone) : undefined,
    });
    await notifyUsers([b.hostId, b.brokerId].filter((x) => x && x !== user.id), `Booking ${b.bookingCode} được cập nhật thông tin khách`, `/${b.hostId === user.id ? "broker" : "host"}/bookings/${b.id}`);
    await emitToUsers([b.hostId, b.brokerId], "booking:update", { bookingId: b.id, propertyId: b.propertyId });
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    console.error(e);
    return { error: "Không lưu được, thử lại" };
  }
  revalidatePath("/host/calendar");
  revalidatePath("/broker/bookings");
  revalidatePath(`/host/bookings/${bookingId}`);
  revalidatePath(`/broker/bookings/${bookingId}`);
  return {};
}
