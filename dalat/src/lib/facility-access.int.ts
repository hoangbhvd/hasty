// Test tích hợp: duyệt cộng tác riêng cho từng cơ sở.
import "dotenv/config";
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "./db";
import { createBooking, BookingError } from "./bookings";
import { calendarProperties } from "./broker-calendar";
import { getDirectoryItem } from "./directory";
import { LinkError, cancelRequest, countPending, requestFacility, respondFacility, respondRequest, requestCollab, setLinkFacilities } from "./links";
import { accessOnProperty } from "./staff";
import { addDays, parseDateOnly, todayVn } from "./format";

const tag = `fa${Date.now()}`;
let host: string, broker: string, broker2: string, otherHost: string;
let a: { id: string; facilityId: string }, b: { id: string; facilityId: string };
let foreign: string;

before(async () => {
  const u = (x: string) => prisma.user.create({ data: { email: `${tag}-${x}@t.local`, fullName: x } });
  host = (await u("host")).id; broker = (await u("broker")).id; broker2 = (await u("broker2")).id; otherHost = (await u("other")).id;
  const p = async (name: string, hostId: string) => {
    const r = await prisma.property.create({ data: { sourceType: "HOST_MANAGED", hostId, name: `${tag}-${name}`, baseWeekdayNet: 1_000_000, baseWeekendNet: 1_000_000 } });
    return { id: r.id, facilityId: r.facilityId! };
  };
  a = await p("a", host); b = await p("b", host);
  foreign = (await p("x", otherHost)).facilityId;
});

after(async () => {
  const ids = [host, otherHost];
  await prisma.conversation.deleteMany({ where: { hostId: { in: ids } } });
  await prisma.transaction.deleteMany({ where: { booking: { hostId: { in: ids } } } });
  await prisma.booking.deleteMany({ where: { hostId: { in: ids } } });
  await prisma.property.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.hostBrokerLink.deleteMany({ where: { hostId: { in: ids } } });
  await prisma.facility.deleteMany({ where: { hostId: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.$disconnect();
});

const seen = async (who: string) => (await calendarProperties(who)).map((p) => p.id).sort();
const state = async (who: string, id: string) => (await getDirectoryItem(who, id))?.link;
const grant = (who: string, facilityId: string) => prisma.facilityAccess.findFirstOrThrow({ where: { facilityId, link: { brokerId: who } } });
const link = (who: string) => prisma.hostBrokerLink.findUnique({ where: { hostId_brokerId: { hostId: host, brokerId: who } } });
const hold = (propertyId: string) => createBooking({
  actorId: broker, as: "BROKER", propertyId, mode: "HOLD", bookingType: "WHOLE_UNIT", roomIds: [],
  checkIn: parseDateOnly(addDays(todayVn(), 3))!, checkOut: parseDateOnly(addDays(todayVn(), 4))!,
  guestName: "Khách A", guestCount: 2, guestTotalPrice: 2_000_000,
});

test("Xin và duyệt một cơ sở: chỉ mở đúng cơ sở đó", async () => {
  await requestFacility(broker, a.facilityId, "xin A");
  assert.equal(await state(broker, a.id), "PENDING");
  assert.equal(await state(broker, b.id), "NONE");
  assert.deepEqual(await seen(broker), []);
  assert.equal(await countPending(host), 1);
  const g = await grant(broker, a.facilityId);
  await assert.rejects(respondFacility(otherHost, g.id, { decision: "APPROVE", tier: "VIP" }), LinkError);
  await respondFacility(host, g.id, { decision: "APPROVE", tier: "VIP" });
  assert.equal(await state(broker, a.id), "APPROVED");
  assert.equal(await state(broker, b.id), "NONE");
  assert.equal((await link(broker))?.tier, "VIP");
  assert.deepEqual(await seen(broker), [a.id]);
  assert.ok(await accessOnProperty(broker, a.id));
  assert.equal(await accessOnProperty(broker, b.id), null);
  await hold(a.id);
  await assert.rejects(hold(b.id), BookingError);
  assert.equal(await countPending(host), 0);
});

test("Từ chối cơ sở thứ hai không ảnh hưởng cơ sở đã duyệt; chủ đổi phạm vi được", async () => {
  await requestFacility(broker, b.facilityId);
  assert.equal(await countPending(host), 1);
  await respondFacility(host, (await grant(broker, b.facilityId)).id, { decision: "REJECT" });
  assert.equal(await state(broker, b.id), "REJECTED");
  assert.equal(await state(broker, a.id), "APPROVED");
  const id = (await link(broker))!.id;
  await assert.rejects(setLinkFacilities(host, id, [foreign]), LinkError);
  await setLinkFacilities(host, id, [b.facilityId]);
  assert.deepEqual(await seen(broker), [b.id]);
  await setLinkFacilities(host, id, null);
  assert.deepEqual(await seen(broker), [a.id, b.id].sort());
  await setLinkFacilities(host, id, []);
  assert.deepEqual(await seen(broker), []);
});

test("CTV mới: huỷ từng cơ sở; bị từ chối hết thì xin lại được", async () => {
  await requestFacility(broker2, a.facilityId);
  await requestFacility(broker2, b.facilityId);
  await cancelRequest(broker2, host, a.facilityId);
  assert.equal(await state(broker2, a.id), "NONE");
  assert.equal(await state(broker2, b.id), "PENDING");
  await cancelRequest(broker2, host, b.facilityId);
  assert.equal(await link(broker2), null);
  await requestFacility(broker2, a.facilityId);
  await respondFacility(host, (await grant(broker2, a.facilityId)).id, { decision: "REJECT" });
  assert.equal((await link(broker2))?.status, "REJECTED");
  await requestFacility(broker2, a.facilityId);
  assert.equal(await state(broker2, a.id), "PENDING");
});

test("Yêu cầu từ link mời: chủ chọn cơ sở lúc chấp nhận", async () => {
  await prisma.hostBrokerLink.deleteMany({ where: { hostId: host, brokerId: broker2 } });
  const l = await requestCollab(broker2, host);
  assert.equal(await countPending(host), 1);
  await assert.rejects(respondRequest(host, l.id, { decision: "APPROVE", tier: "STANDARD", facilityIds: [] }), LinkError);
  await respondRequest(host, l.id, { decision: "APPROVE", tier: "STANDARD", facilityIds: [b.facilityId] });
  assert.deepEqual(await seen(broker2), [b.id]);
});
