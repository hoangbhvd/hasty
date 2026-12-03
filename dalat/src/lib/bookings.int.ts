// Test tích hợp trên DB thật (DATABASE_URL). Chạy: npm run test:int
import "dotenv/config";
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "./db";
import { getVoucherData } from "./voucher";
import { setRentalLabel } from "./voucher-link";
import { facilityFor, moveProperty, saveFacility } from "./facilities";
import { createExternalProperty, parseExternalInput } from "./external-property";
import { createTransaction, decideTransaction, groupLedger, groupMembers } from "./booking-finance";
import { BookingError, createBooking, createGroupBooking, editBooking, transitionBooking, transitionGroup, type CreateInput } from "./bookings";
import { expireHold, sendCheckinReminder, sweepExpiredHolds } from "./booking-jobs";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const tag = `it${Date.now()}`;
let hostId: string, brokerId: string, otherBrokerId: string, propId: string, extId: string;
let roomA: string, roomB: string;

const base = (over: Partial<CreateInput>): CreateInput => ({
  actorId: brokerId, as: "BROKER", propertyId: propId, mode: "CONFIRM", bookingType: "WHOLE_UNIT", roomIds: [],
  checkIn: d("2030-03-01"), checkOut: d("2030-03-03"), guestName: "Khách", guestCount: 2, ...over,
});
const facilityOfProp = async () => (await prisma.property.findUniqueOrThrow({ where: { id: propId } })).facilityId!;
const attempt = (i: CreateInput) => createBooking(i).then(() => "ok", (e) => (e instanceof BookingError ? "blocked" : `ERR ${e}`));

before(async () => {
  const mk = (n: string) => prisma.user.create({ data: { email: `${tag}-${n}@t.local`, fullName: n, phone: null } });
  hostId = (await mk("host")).id; brokerId = (await mk("broker")).id; otherBrokerId = (await mk("other")).id;
  await prisma.hostBrokerLink.create({ data: { hostId, brokerId, status: "APPROVED", allowInstantBook: true, tier: "VIP" } });
  const p = await prisma.property.create({
    data: { sourceType: "HOST_MANAGED", hostId, name: tag, allowWholeUnit: true, allowIndividualRooms: true, baseWeekdayNet: 1000, baseWeekendNet: 2000 },
  });
  propId = p.id;
  roomA = (await prisma.room.create({ data: { propertyId: propId, name: "A", maxGuests: 2, baseWeekdayNet: 300, baseWeekendNet: 400 } })).id;
  roomB = (await prisma.room.create({ data: { propertyId: propId, name: "B", maxGuests: 2, baseWeekdayNet: 300, baseWeekendNet: 400 } })).id;
  extId = (await prisma.property.create({ data: { sourceType: "BROKER_EXTERNAL", createdByBrokerId: brokerId, name: `${tag}-ext` } })).id;
});

after(async () => {
  const ids = [propId, extId];
  await prisma.message.deleteMany({ where: { conversation: { booking: { propertyId: { in: ids } } } } });
  await prisma.conversation.deleteMany({ where: { booking: { propertyId: { in: ids } } } });
  await prisma.booking.deleteMany({ where: { propertyId: { in: ids } } });
  await prisma.property.deleteMany({ where: { id: { in: ids } } });
  await prisma.hostBrokerLink.deleteMany({ where: { hostId } });
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.$disconnect();
});

test("10 parallel whole-unit bookings on same dates → exactly one wins", async () => {
  const res = await Promise.all(Array.from({ length: 10 }, () => attempt(base({}))));
  assert.equal(res.filter((r) => r === "ok").length, 1, JSON.stringify(res));
  assert.ok(res.every((r) => r === "ok" || r === "blocked"), JSON.stringify(res));
});

test("whole unit vs rooms racing → cross-lock keeps exactly one group", async () => {
  const dates = { checkIn: d("2030-04-01"), checkOut: d("2030-04-03") };
  const res = await Promise.all([
    attempt(base({ ...dates, bookingType: "WHOLE_UNIT" })),
    attempt(base({ ...dates, bookingType: "ROOMS", roomIds: [roomA] })),
    attempt(base({ ...dates, bookingType: "ROOMS", roomIds: [roomB] })),
    attempt(base({ ...dates, bookingType: "ROOMS", roomIds: [roomA, roomB], guestCount: 4 })),
  ]);
  assert.ok(res.every((r) => r === "ok" || r === "blocked"), JSON.stringify(res));
  const rows = await prisma.booking.findMany({ where: { propertyId: propId, checkIn: dates.checkIn }, include: { rooms: true } });
  const whole = rows.filter((r) => r.bookingType === "WHOLE_UNIT");
  const roomIdsUsed = rows.flatMap((r) => r.rooms.map((x) => x.roomId));
  // hoặc đúng 1 nguyên căn và 0 phòng, hoặc 0 nguyên căn và các phòng không trùng nhau
  assert.ok((whole.length === 1 && roomIdsUsed.length === 0) || (whole.length === 0 && new Set(roomIdsUsed).size === roomIdsUsed.length && roomIdsUsed.length > 0));
});

test("rooms: different rooms OK, same room blocked, whole unit blocked", async () => {
  const dates = { checkIn: d("2030-05-01"), checkOut: d("2030-05-03") };
  await createBooking(base({ ...dates, bookingType: "ROOMS", roomIds: [roomA] }));
  await createBooking(base({ ...dates, bookingType: "ROOMS", roomIds: [roomB] }));
  assert.equal(await attempt(base({ ...dates, bookingType: "ROOMS", roomIds: [roomA] })), "blocked");
  assert.equal(await attempt(base({ ...dates, bookingType: "WHOLE_UNIT" })), "blocked");
});

test("back-to-back stays allowed (check-out day == next check-in)", async () => {
  await createBooking(base({ checkIn: d("2030-06-01"), checkOut: d("2030-06-03") }));
  assert.equal(await attempt(base({ checkIn: d("2030-06-03"), checkOut: d("2030-06-05") })), "ok");
  assert.equal(await attempt(base({ checkIn: d("2030-06-02"), checkOut: d("2030-06-04") })), "blocked");
});

test("pricing + commission; price below net rejected; weekend nights", async () => {
  // 2030-07-05 là Thứ Sáu → đêm 5 (T6) + đêm 6 (T7) = 2000 + 2000
  const b = await createBooking(base({ checkIn: d("2030-07-05"), checkOut: d("2030-07-07"), guestTotalPrice: 5000 }));
  assert.equal(Number(b.hostNetPrice), 4000);
  assert.equal(Number(b.commissionAmount), 1000);
  assert.match(b.bookingCode, /^DL-\d{4}-\d{3}$/);
  assert.equal(await attempt(base({ checkIn: d("2030-08-01"), checkOut: d("2030-08-02"), guestTotalPrice: 1 })), "blocked");
});

test("host cannot be impersonated: unlinked broker and wrong owner are rejected", async () => {
  assert.equal(await attempt(base({ actorId: otherBrokerId, checkIn: d("2030-09-01"), checkOut: d("2030-09-02") })), "blocked");
  assert.equal(await attempt(base({ actorId: brokerId, as: "HOST", checkIn: d("2030-09-01"), checkOut: d("2030-09-02") })), "blocked");
});

test("hold blocks, expired hold does not, expireHold cancels + system message", async () => {
  const dates = { checkIn: d("2030-10-01"), checkOut: d("2030-10-03") };
  const h = await createBooking(base({ ...dates, mode: "HOLD" }));
  assert.equal(h.status, "HOLDING");
  assert.equal(await attempt(base({ ...dates, actorId: brokerId })), "blocked");

  await prisma.booking.update({ where: { id: h.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
  assert.equal(await attempt(base({ ...dates, checkIn: d("2030-10-01"), checkOut: d("2030-10-03") })), "ok"); // hold hết hạn không chiếm lịch

  assert.equal(await expireHold(h.id), true);
  assert.equal(await expireHold(h.id), false); // idempotent
  assert.equal((await prisma.booking.findUniqueOrThrow({ where: { id: h.id } })).status, "CANCELLED");
  const msgs = await prisma.message.findMany({ where: { conversation: { bookingId: h.id } } });
  assert.ok(msgs.some((m) => m.senderId === null && /tự động huỷ/.test(m.content ?? "")));
});

test("confirm: valid hold confirms; expired hold cannot; sweep cancels leftovers", async () => {
  const a = await createBooking(base({ checkIn: d("2030-11-01"), checkOut: d("2030-11-02"), mode: "HOLD" }));
  const ok = await transitionBooking(brokerId, a.id, "CONFIRM");
  assert.equal(ok.status, "CONFIRMED");

  const b = await createBooking(base({ checkIn: d("2030-11-10"), checkOut: d("2030-11-11"), mode: "HOLD" }));
  await prisma.booking.update({ where: { id: b.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
  await assert.rejects(transitionBooking(hostId, b.id, "CONFIRM"), BookingError);
  assert.ok((await sweepExpiredHolds()) >= 1);
  assert.equal((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status, "CANCELLED");
  await assert.rejects(transitionBooking(otherBrokerId, a.id, "CANCEL"), BookingError); // người ngoài
});

test("homestay ngoài: chặn trùng như căn trên app, đặt được phòng lẻ và ghép trong cơ sở", async () => {
  const dates = { checkIn: d("2030-12-01"), checkOut: d("2030-12-03"), hostNetPrice: 800, guestTotalPrice: 1000 };
  const mkExt = (over: Partial<CreateInput> = {}) => createBooking(base({ propertyId: extId, manualRoomInfo: "Phòng 2", ...dates, ...over }));
  const a = await mkExt();
  assert.equal(a.status, "CONFIRMED");
  assert.equal(a.bookingType, "WHOLE_UNIT");
  assert.equal(a.hostId, null);
  await assert.rejects(mkExt(), BookingError); // trùng ngày bị chặn
  await assert.rejects(mkExt({ actorId: otherBrokerId }), BookingError);
  await assert.rejects(mkExt({ mode: "HOLD", checkIn: d("2030-12-10"), checkOut: d("2030-12-11") }), BookingError);

  const ext = await prisma.property.findUniqueOrThrow({ where: { id: extId } });
  const second = await createExternalProperty(brokerId, parseExternalInput({ name: `${tag}-ext2`, area: "KHAC", facilityId: ext.facilityId! }));
  await prisma.property.update({ where: { id: second.id }, data: { allowIndividualRooms: true } });
  const r1 = (await prisma.room.create({ data: { propertyId: second.id, name: "201", maxGuests: 2 } })).id;
  const r2 = (await prisma.room.create({ data: { propertyId: second.id, name: "202", maxGuests: 2 } })).id;
  try {
    const g = { checkIn: d("2030-12-20"), checkOut: d("2030-12-22") };
    const made = await createGroupBooking([mkInput({ ...g }), mkInput({ ...g, propertyId: second.id, bookingType: "ROOMS", roomIds: [r1] })]);
    assert.equal(made.length, 2);
    await assert.rejects(createBooking(mkInput({ ...g, propertyId: second.id })), BookingError); // nguyên căn bị phòng lẻ khoá
    await createBooking(mkInput({ ...g, propertyId: second.id, bookingType: "ROOMS", roomIds: [r2] })); // phòng khác vẫn được
  } finally {
    await prisma.message.deleteMany({ where: { conversation: { booking: { propertyId: second.id } } } });
    await prisma.conversation.deleteMany({ where: { booking: { propertyId: second.id } } });
    await prisma.booking.deleteMany({ where: { propertyId: second.id } });
    await prisma.property.delete({ where: { id: second.id } });
  }
  function mkInput(over: Partial<CreateInput>) {
    return base({ propertyId: extId, hostNetPrice: 800, guestTotalPrice: 1000, ...over });
  }
});

test("check-in reminder only for confirmed bookings", async () => {
  const c = await createBooking(base({ checkIn: d("2031-01-10"), checkOut: d("2031-01-11") }));
  assert.equal(await sendCheckinReminder(c.id), true);
  await transitionBooking(brokerId, c.id, "CANCEL");
  assert.equal(await sendCheckinReminder(c.id), false);
});

test("booking ghép: nguyên căn này + phòng lẻ căn khác; trùng ở bất kỳ căn nào thì không tạo gì", async () => {
  const other = await prisma.property.create({
    data: { sourceType: "HOST_MANAGED", hostId, facilityId: await facilityOfProp(), name: `${tag}-g`, allowWholeUnit: true, allowIndividualRooms: false, baseWeekdayNet: 500, baseWeekendNet: 500 },
  });
  const dates = { checkIn: d("2030-09-02"), checkOut: d("2030-09-04") };
  try {
    const made = await createGroupBooking([
      base({ ...dates, propertyId: other.id }),
      base({ ...dates, bookingType: "ROOMS", roomIds: [roomA], guestCount: 8 }),
    ]);
    assert.equal(made.length, 2);
    assert.ok(made[0].groupId && made[0].groupId === made[1].groupId);
    // phòng lẻ đã đặt → nguyên căn đó bị chặn; ngược lại căn nguyên đã đặt thì đơn ghép mới không tạo được gì
    assert.equal(await attempt(base({ ...dates, bookingType: "WHOLE_UNIT" })), "blocked");
    const before = await prisma.booking.count({ where: { propertyId: { in: [propId, other.id] } } });
    await assert.rejects(createGroupBooking([base({ ...dates, bookingType: "ROOMS", roomIds: [roomB] }), base({ ...dates, propertyId: other.id })]), BookingError);
    assert.equal(await prisma.booking.count({ where: { propertyId: { in: [propId, other.id] } } }), before);
  } finally {
    const where = { booking: { propertyId: other.id } };
    await prisma.message.deleteMany({ where: { conversation: where } });
    await prisma.conversation.deleteMany({ where });
    await prisma.booking.deleteMany({ where: { propertyId: other.id } });
    await prisma.property.delete({ where: { id: other.id } });
  }
});

test("đơn ghép: phiếu chung cộng tiền + hình thức thuê sửa được; xác nhận/huỷ cả đơn", async () => {
  const other = await prisma.property.create({
    data: { sourceType: "HOST_MANAGED", hostId, facilityId: await facilityOfProp(), name: "Căn 3", allowWholeUnit: true, baseWeekdayNet: 500, baseWeekendNet: 500 },
  });
  const dates = { checkIn: d("2030-10-07"), checkOut: d("2030-10-09") };
  try {
    const made = await createGroupBooking([
      base({ ...dates, mode: "HOLD", propertyId: other.id, guestTotalPrice: 2000 }),
      base({ ...dates, mode: "HOLD", bookingType: "ROOMS", roomIds: [roomA], guestTotalPrice: 900 }),
    ]);
    const token = made[0].groupVoucherToken!;
    let v = (await getVoucherData(token))!;
    assert.equal(v.roomTotal, 2900);
    assert.equal(v.roomLabel, `Căn 3 + phòng A (${tag})`);
    assert.equal(v.status, "HOLDING");
    // phiếu riêng của từng booking không lộ căn khác
    assert.ok((await getVoucherData(made[0].voucherToken))!.roomTotal < 2900);

    await setRentalLabel(brokerId, made[0].id, "Căn 3 + phòng 201");
    assert.equal((await getVoucherData(token))!.roomLabel, "Căn 3 + phòng 201");
    await assert.rejects(setRentalLabel(hostId, made[0].id, "x"));

    assert.equal((await transitionGroup(brokerId, made[0].id, "CONFIRM")).length, 2);
    assert.equal((await getVoucherData(token))!.status, "CONFIRMED");
    await assert.rejects(transitionGroup(otherBrokerId, made[0].id, "CANCEL"), BookingError);
    assert.equal((await transitionGroup(brokerId, made[1].id, "CANCEL")).length, 2);
    v = (await getVoucherData(token))!;
    assert.equal(v.status, "CANCELLED");
  } finally {
    const where = { booking: { groupId: { not: null }, checkIn: dates.checkIn } };
    await prisma.message.deleteMany({ where: { conversation: where } });
    await prisma.conversation.deleteMany({ where });
    await prisma.booking.deleteMany({ where: { checkIn: dates.checkIn, propertyId: { in: [other.id, propId] } } });
    await prisma.property.delete({ where: { id: other.id } });
  }
});

test("cơ sở: căn tự gắn cơ sở theo địa chỉ; đơn ghép khác cơ sở bị chặn", async () => {
  const mk = (name: string, address?: string) => prisma.property.create({ data: { sourceType: "HOST_MANAGED", hostId, name: `${tag}-${name}`, address, allowWholeUnit: true, baseWeekdayNet: 1, baseWeekendNet: 1 } });
  const a = await mk("c1", "12 Đồi Thông"), b = await mk("c2", " 12 đồi thông "), c = await mk("c3", "Nơi khác");
  try {
    assert.ok(a.facilityId && a.facilityId === b.facilityId);
    assert.notEqual(a.facilityId, c.facilityId);
    const dates = { checkIn: d("2030-11-04"), checkOut: d("2030-11-05"), actorId: hostId, as: "HOST" as const };
    await assert.rejects(createGroupBooking([base({ ...dates, propertyId: a.id }), base({ ...dates, propertyId: c.id })]), /cùng một cơ sở/);
    await moveProperty(hostId, c.id, a.facilityId!);
    // c có địa chỉ riêng từ lúc tạo (cơ sở riêng của nó), chuyển sang cơ sở a thì lấy theo a
    assert.equal((await prisma.property.findUniqueOrThrow({ where: { id: c.id } })).address, "12 Đồi Thông");
    const get = async (id: string) => prisma.property.findUniqueOrThrow({ where: { id } });
    // sửa riêng SĐT quản gia ở căn c; đổi thông tin cơ sở thì a nhận hết, c giữ phần sửa riêng
    await prisma.property.update({ where: { id: c.id }, data: await facilityFor(hostId, a.facilityId!, { caretakerPhone: "0911000000" }) });
    await saveFacility(hostId, a.facilityId!, { name: "Khu", address: "Địa chỉ mới", googleMapsUrl: null, area: "TRUNG_TAM", ownerName: "Cô Lan", ownerPhone: "0922000000", caretakerPhone: "0933000000" });
    assert.deepEqual([(await get(a.id)).address, (await get(a.id)).caretakerPhone, (await get(a.id)).externalHostName, (await get(a.id)).area], ["Địa chỉ mới", "0933000000", "Cô Lan", "TRUNG_TAM"]);
    assert.deepEqual([(await get(c.id)).address, (await get(c.id)).caretakerPhone], ["Địa chỉ mới", "0911000000"]);
    await assert.rejects(moveProperty(otherBrokerId, c.id, a.facilityId!));
  } finally {
    const ids = [a.id, b.id, c.id];
    await prisma.property.deleteMany({ where: { id: { in: ids } } });
    await prisma.facility.deleteMany({ where: { hostId, properties: { none: {} } } });
  }
});

test("booking nhiều căn: thu cọc một lần chia cho các căn, duyệt cùng lúc; sửa giá là sửa tổng", async () => {
  const other = await prisma.property.create({ data: { sourceType: "HOST_MANAGED", hostId, facilityId: await facilityOfProp(), name: "Căn 9", allowWholeUnit: true, baseWeekdayNet: 500, baseWeekendNet: 500 } });
  const dates = { checkIn: d("2030-08-05"), checkOut: d("2030-08-06") };
  try {
    const made = await createGroupBooking([
      base({ ...dates, propertyId: other.id, guestTotalPrice: 3000 }),
      base({ ...dates, bookingType: "ROOMS", roomIds: [roomA], guestTotalPrice: 1000 }),
    ]);
    // CTV báo đã chuyển cho chủ → chờ chủ duyệt
    const t = await createTransaction(brokerId, made[0].id, { direction: "BROKER>HOST", txType: "DEPOSIT", amount: 2000 });
    const rows = await prisma.transaction.findMany({ where: { booking: { groupId: made[0].groupId } } });
    assert.equal(rows.length, 2);
    assert.equal(rows.reduce((s, r) => s + Number(r.amount), 0), 2000);
    await decideTransaction(hostId, rows[1].id, "CONFIRM");
    assert.equal(await prisma.transaction.count({ where: { groupTxId: t.groupTxId, status: "CONFIRMED" } }), 2);
    let l = groupLedger(await groupMembers(brokerId, made[0]));
    assert.equal(l.guestPayable, 4000);
    await createTransaction(brokerId, made[1].id, { direction: "GUEST>BROKER", txType: "DEPOSIT", amount: 4000 });
    l = groupLedger(await groupMembers(brokerId, made[0]));
    assert.equal(l.guestRemaining, 0);
    await assert.rejects(createTransaction(brokerId, made[0].id, { direction: "BROKER>GUEST", txType: "REFUND", amount: 4001 }));

    await editBooking(brokerId, made[1].id, { guestName: "Khách", guestCount: 2, guestTotalPrice: 6000 });
    const after = await prisma.booking.findMany({ where: { groupId: made[0].groupId } });
    assert.equal(after.reduce((s, r) => s + Number(r.guestTotalPrice), 0), 6000);
    assert.ok(after.every((r) => Number(r.guestTotalPrice) >= Number(r.hostNetPrice)));
  } finally {
    const ids = { booking: { checkIn: dates.checkIn, propertyId: { in: [other.id, propId] } } };
    await prisma.message.deleteMany({ where: { conversation: ids } });
    await prisma.conversation.deleteMany({ where: ids });
    await prisma.booking.deleteMany({ where: { checkIn: dates.checkIn, propertyId: { in: [other.id, propId] } } });
    await prisma.property.delete({ where: { id: other.id } });
  }
});
