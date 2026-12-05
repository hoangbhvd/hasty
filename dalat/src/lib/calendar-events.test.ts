import { test } from "node:test";
import assert from "node:assert/strict";
import { eventText, facilityColors, mergeEvents, unitText, type CalSource } from "./calendar-events";

test("phần thuê: cơ sở một căn không nhắc tên căn; nhiều căn thì nêu căn", () => {
  const whole = { bookingType: "WHOLE_UNIT", roomNames: [] };
  assert.equal(unitText(whole, { unitName: "Villa", solo: true }), "Nguyên căn");
  assert.equal(unitText(whole, { unitName: "căn 3", solo: false }), "Nguyên căn căn 3");
  assert.equal(unitText({ bookingType: "ROOMS", roomNames: ["201"] }, { unitName: "Căn 5", solo: false }), "phòng 201 (Căn 5)");
});

test("đơn nhiều căn gộp một khối; lịch kín của người khác không gộp, không lộ khách", () => {
  const e: CalSource = { bookingId: "a", groupId: "g", facilityId: "f", checkIn: new Date(0), checkOut: new Date(86_400_000), status: "CONFIRMED", guestName: "Nam", guestPhone: "09", what: "Nguyên căn Căn 1" };
  const [m, ...rest] = mergeEvents([e, { ...e, bookingId: "b", what: "phòng 201 (Căn 2)" }]);
  assert.equal(rest.length, 0);
  assert.equal(eventText(m, "Đồi Thông"), "Đồi Thông · Nguyên căn Căn 1 + phòng 201 (Căn 2)\nNam\n09");
  const busy = { ...e, bookingId: null, groupId: null, guestName: null, guestPhone: null, what: "Căn 1" };
  assert.equal(mergeEvents([busy, busy]).length, 2);
  assert.equal(eventText(busy, "Đồi Thông"), "Đồi Thông · Kín (Căn 1)");
});

test("lịch tô màu theo cơ sở: bỏ tên cơ sở, viết hoa phần thuê, đơn giữ phòng có ⏳", () => {
  const e: CalSource = { bookingId: "a", groupId: null, facilityId: "f", checkIn: new Date(0), checkOut: new Date(86_400_000), status: "CONFIRMED", guestName: "Nam", guestPhone: "09", what: "phòng 201 (Căn 5)" };
  assert.equal(eventText(e, null), "Phòng 201 (Căn 5)\nNam\n09");
  assert.equal(eventText({ ...e, status: "HOLDING" }, null), "⏳ Phòng 201 (Căn 5)\nNam\n09");
  assert.equal(eventText({ ...e, guestName: null, what: "" }, null), "Kín");
  const c = facilityColors(["x", "y"]);
  assert.notEqual(c.get("x"), c.get("y"));
  assert.equal(facilityColors(["x", "y", "z"]).get("y"), c.get("y"));
});
