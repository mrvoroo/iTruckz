import { test } from "node:test";
import assert from "node:assert/strict";
import { businessToday, calendarDay } from "./business-day.ts";
import { hourSpan, isCalendar, nOrders, parseFilter, parseRange, quarters, reportQuery, versus, waNumber } from "./reports.ts";

test("الفترات", () => {
  const t = "2027-03-01";
  assert.deepEqual(parseRange({}, t), { key: "today", from: t, to: t });
  assert.deepEqual(parseRange({ p: "last" }, t), { key: "last", from: "2027-02-01", to: "2027-02-28" });
  assert.deepEqual(parseRange({ p: "7d" }, t), { key: "7d", from: "2027-02-23", to: t });
  assert.deepEqual(parseRange({ p: "custom", from: "2027-02-10", to: "2027-02-05" }, t), { key: "custom", from: "2027-02-05", to: "2027-02-10" }, "مقلوبة");
  assert.equal(parseRange({ p: "custom", from: "2020-01-01", to: "2030-01-01" }, t).to, t, "ما نتعداش النهارده");
  assert.equal(parseRange({ p: "custom", from: "2020-01-01", to: "2030-01-01" }, t).from, "2026-02-24", "ولا حد السنة");
  assert.equal(parseRange({ p: "custom", from: "2027-02-31", to: "x" }, t).key, "today", "تاريخ مش موجود");
});

test("الأرباع: خمسة، والحالي لحد النهارده", () => {
  const q = quarters("2027-02-10");
  assert.deepEqual(q[0], { key: "2027-1", label: "الربع الأول 2027", from: "2027-01-01", to: "2027-02-10" });
  assert.deepEqual([q[1].from, q[1].to, q[4].key], ["2026-10-01", "2026-12-31", "2026-1"]);
});

test("الرابط والفلتر: القيمة الغلط بتتشال", () => {
  assert.equal(reportQuery({ key: "7d", from: "a", to: "b" }, null, { metric: "vat", hour: 0, staff: null }), "p=7d&metric=vat&hour=0");
  assert.deepEqual(parseFilter({ metric: "vat", calendar: "1" }), { metric: "vat", calendar: "1" });
  assert.deepEqual(["metric=vat&calendar=1", "metric=no_invoice", "metric=vat", "metric=cost&calendar=1"].map((s) => isCalendar(Object.fromEntries(new URLSearchParams(s)))), [true, true, false, false]);
  assert.deepEqual(parseFilter({ metric: "vat", calendar: "2" }), { metric: "vat" });
  assert.deepEqual(parseFilter({ metric: "drop", hour: "24", dow: "7", staff: "1", method: ["cash"], seg: "new" }), { seg: "new" });
});

test("الكلام", () => {
  assert.equal(hourSpan(20), "8\u00a0–\u00a011 بالليل");
  assert.equal(hourSpan(23), "11\u00a0–\u00a02 بالليل");
  assert.equal(versus("2026-12-15", "2026-12-15", true), "الثلاثاء اللي فات لنفس الساعة");
  assert.equal(waNumber("0501234567"), "966501234567");
  assert.equal(waNumber("12"), null);
});

test("العدد ومعدوده", () => {
  assert.deepEqual([1, 2, 3, 10, 11, 100, 103, 1235].map(nOrders), ["طلب واحد", "طلبين", "3 طلبات", "10 طلبات", "11 طلب", "100 طلب", "103 طلبات", "1,235 طلب"]);
});

test("الضريبة بالتقويم: 1 الفجر أول يناير في الربع الجديد، ويوم العربة لسه القديم", () => {
  const at = new Date("2026-12-31T22:00:00Z"); // 1 الفجر في الرياض
  assert.equal(businessToday("04:00", at), "2026-12-31");
  assert.equal(calendarDay(at), "2027-01-01");
  assert.deepEqual(quarters(calendarDay(at))[0], { key: "2027-1", label: "الربع الأول 2027", from: "2027-01-01", to: "2027-01-01" });
});
