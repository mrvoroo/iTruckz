import { test } from "node:test";
import assert from "node:assert/strict";
import { canSell, renewal } from "./subscription.ts";

const now = Date.parse("2027-01-10T12:00:00Z");
const day = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

test("التجربة: تبيع لحد ما تخلص", () => {
  assert.equal(canSell({ status: "trial", trialEndsAt: iso(now + day), paidUntil: null }, now), true);
  assert.equal(canSell({ status: "trial", trialEndsAt: iso(now - 1), paidUntil: null }, now), false);
});

test("المشترك: يبيع لحد الانتهاء + يومين سماح", () => {
  const t = (ms: number) => ({ status: "active", trialEndsAt: iso(now), paidUntil: iso(ms) });
  assert.equal(canSell(t(now + day), now), true);
  assert.equal(canSell(t(now - day), now), true); // في السماح
  assert.equal(canSell(t(now - 3 * day), now), false);
  assert.equal(canSell({ status: "active", trialEndsAt: iso(now), paidUntil: null }, now), true);
});

test("الموقوف ما يبيعش", () => {
  assert.equal(canSell({ status: "suspended", trialEndsAt: iso(now + day), paidUntil: iso(now + 9 * day) }, now), false);
});

test("تنبيه التجديد", () => {
  const t = (ms: number) => ({ status: "active", trialEndsAt: iso(now), paidUntil: iso(ms) });
  assert.equal(renewal(t(now + 10 * day), now), null);
  assert.deepEqual(renewal(t(now + 3 * day), now), { kind: "soon", days: 3 });
  assert.deepEqual(renewal(t(now - 12 * 3_600_000), now), { kind: "grace", days: 2 });
  assert.equal(renewal(t(now - 3 * day), now), null);
});
