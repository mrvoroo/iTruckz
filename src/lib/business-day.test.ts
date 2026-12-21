import { test } from "node:test";
import assert from "node:assert/strict";
import { businessToday } from "./business-day.ts";

// لازم يطابق app.business_day في الداتابيز (نفس أمثلة 90_payments_ledger.sql)
test("بيع الجمعة 02:30 = الخميس", () => assert.equal(businessToday("04:00:00", new Date("2026-12-25T02:30:00+03:00")), "2026-12-24"));
test("بيع 04:01 = الجمعة", () => assert.equal(businessToday("04:00:00", new Date("2026-12-25T04:01:00+03:00")), "2026-12-25"));
test("4 بالظبط = يوم جديد", () => assert.equal(businessToday("04:00:00", new Date("2026-12-25T04:00:00+03:00")), "2026-12-25"));
test("آخر اليوم نص الليل", () => assert.equal(businessToday("00:00:00", new Date("2026-12-25T00:10:00+03:00")), "2026-12-25"));
