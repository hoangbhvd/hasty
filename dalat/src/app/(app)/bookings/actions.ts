"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { BookingError, createBooking, createGroupBooking, editBooking, markCleaned, transitionBooking, transitionGroup, type Transition } from "@/lib/bookings";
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

const schema = z.object({
  as: z.enum(["HOST", "BROKER"]),
  mode: z.enum(["HOLD", "CONFIRM"]),
  propertyId: z.uuid(),
  bookingType: z.enum(["WHOLE_UNIT", "ROOMS"]),
  roomIds: z.array(z.uuid()),
  checkIn: z.string(),
  checkOut: z.string(),
  guestName: z.string().trim().min(2, "Nhập tên khách").max(100),
  guestPhone: optPhone,
  guestCount: z.coerce.number().int().min(1, "Số người lớn tối thiểu 1").max(100),
  childCount: z.coerce.number().int().min(0, "Số trẻ em không hợp lệ").max(100).catch(0),
  guestNote: optText,
  guestTotalPrice: optMoney,
  hostNetPrice: optMoney,
  nightlyPrices: z.string().optional().transform((s) => (s ? s.split(",").map((x) => Number(x)) : undefined)),
  checkInTime: z.string().regex(TIME, "Giờ nhận phòng không hợp lệ").optional().catch(undefined),
  checkOutTime: z.string().regex(TIME, "Giờ trả phòng không hợp lệ").optional().catch(undefined),
  manualRoomInfo: optText,
});

export async function createBookingAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const raw = Object.fromEntries(fd.entries());
  const parsed = schema.safeParse({ ...raw, roomIds: fd.getAll("roomIds").map(String) });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  if (v.as === "HOST" && !user.isHost) return { error: "Tài khoản chưa bật chế độ Chủ nhà" };
  if (v.as === "BROKER" && !user.isBroker) return { error: "Tài khoản chưa bật chế độ CTV" };
  const checkIn = parseDateOnly(v.checkIn);
  const checkOut = parseDateOnly(v.checkOut);
  if (!checkIn || !checkOut) return { error: "Ngày không hợp lệ" };

  let booking;
  try {
    booking = await createBooking({
      actorId: user.id, as: v.as, mode: v.mode, propertyId: v.propertyId, bookingType: v.bookingType,
      roomIds: v.roomIds, checkIn, checkOut, guestName: v.guestName,
      guestPhone: v.guestPhone ? (normalizePhone(v.guestPhone) ?? v.guestPhone) : undefined,
      guestCount: v.guestCount, childCount: v.childCount, guestNote: v.guestNote,
      guestTotalPrice: v.guestTotalPrice, nightlyPrices: v.nightlyPrices, checkInTime: v.checkInTime, checkOutTime: v.checkOutTime, hostNetPrice: v.hostNetPrice, manualRoomInfo: v.manualRoomInfo,
    });
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    console.error(e);
    return { error: "Không tạo được booking, thử lại" };
  }

  // Job nền (lỗi Redis không làm hỏng booking — worker còn có job quét dự phòng)
  if (booking.status === "HOLDING" && booking.holdExpiresAt) await scheduleHoldExpiry(booking.id, booking.holdExpiresAt);
  if (booking.status === "CONFIRMED") await scheduleCheckinReminder(booking.id, booking.checkIn);
  const access = v.as === "BROKER" && booking.status === "CONFIRMED" ? await accessOnProperty(user.id, booking.propertyId) : null;
  if (access?.role === "CO_HOST") {
    // Co-host chốt ngay không qua chủ duyệt → báo chủ nhà
    const prop = await prisma.property.findUnique({ where: { id: booking.propertyId }, select: { name: true } });
    await notifyUsers([booking.hostId], `Co-host ${user.fullName} vừa chốt đơn mới tại ${prop?.name ?? "căn"} ngày ${v.checkIn} - ${v.checkOut}`, `/host/bookings/${booking.id}`);
  } else {
    await notifyUsers([booking.hostId === user.id ? null : booking.hostId], `Booking mới ${booking.bookingCode} — ${booking.guestName}`, `/host/bookings/${booking.id}`);
  }
  await emitToUsers([booking.hostId, booking.brokerId], "booking:update", { bookingId: booking.id, propertyId: booking.propertyId });

  revalidatePath("/host/calendar");
  revalidatePath("/broker/bookings");
  // Mở thẳng booking vừa tạo để gửi phiếu xác nhận cho khách
  redirect(`/${v.as === "HOST" ? "host" : "broker"}/bookings/${booking.id}`);
}

const groupSchema = z.object({
  as: z.enum(["HOST", "BROKER"]),
  mode: z.enum(["HOLD", "CONFIRM"]),
  items: z.array(z.object({
    propertyId: z.uuid(),
    bookingType: z.enum(["WHOLE_UNIT", "ROOMS"]),
    roomIds: z.array(z.uuid()),
    guestTotalPrice: z.number().int().min(0).optional(),
    hostNetPrice: z.number().int().min(0).optional(),
  })).min(1, "Chọn ít nhất một căn hoặc phòng").max(20),
  checkIn: z.string(),
  checkOut: z.string(),
  guestName: z.string().trim().min(2, "Nhập tên khách").max(100),
  guestPhone: optPhone,
  guestCount: z.coerce.number().int().min(1, "Số người lớn tối thiểu 1").max(100),
  childCount: z.coerce.number().int().min(0, "Số trẻ em không hợp lệ").max(100).catch(0),
  guestNote: optText,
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

  let bookings;
  try {
    bookings = await createGroupBooking(v.items.map((it) => ({
      ...it, actorId: user.id, as: v.as, mode: v.mode, checkIn, checkOut, guestName: v.guestName,
      guestPhone: v.guestPhone ? (normalizePhone(v.guestPhone) ?? v.guestPhone) : undefined,
      guestCount: v.guestCount, childCount: v.childCount, guestNote: v.guestNote,
    })));
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    console.error(e);
    return { error: "Không tạo được booking, thử lại" };
  }

  for (const b of bookings) {
    if (b.status === "HOLDING" && b.holdExpiresAt) await scheduleHoldExpiry(b.id, b.holdExpiresAt);
    if (b.status === "CONFIRMED") await scheduleCheckinReminder(b.id, b.checkIn);
    await notifyUsers([b.hostId === user.id ? null : b.hostId], `Booking mới ${b.bookingCode} — ${b.guestName} (đơn ghép ${bookings.length} căn)`, `/host/bookings/${b.id}`);
    await emitToUsers([b.hostId, b.brokerId], "booking:update", { bookingId: b.id, propertyId: b.propertyId });
  }
  revalidatePath("/host/calendar");
  revalidatePath("/broker/bookings");
  redirect(`/${v.as === "HOST" ? "host" : "broker"}/bookings/${bookings[0].id}`);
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
