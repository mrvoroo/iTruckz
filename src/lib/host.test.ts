import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveHost, internalPath, isInternalPath } from "./host.ts";

const R = "itruckz.com";

test("صفحة البيع", () => {
  assert.deepEqual(resolveHost("itruckz.com", R), { kind: "marketing" });
  assert.deepEqual(resolveHost("www.itruckz.com", R), { kind: "marketing" });
  assert.deepEqual(resolveHost("ITRUCKZ.com:443", R), { kind: "marketing" });
});

test("لوحة المنصة", () => {
  assert.deepEqual(resolveHost("app.itruckz.com", R), { kind: "platform" });
});

test("رابط العربة", () => {
  assert.deepEqual(resolveHost("karak-abu-fahad.itruckz.com", R), { kind: "tenant", slug: "karak-abu-fahad" });
  assert.deepEqual(resolveHost("karak.localhost:3000", "localhost:3000"), { kind: "tenant", slug: "karak" });
});

test("روابط مرفوضة أو خارجية", () => {
  assert.deepEqual(resolveHost("a.b.itruckz.com", R), { kind: "passthrough" });
  assert.deepEqual(resolveHost("bad_slug.itruckz.com", R), { kind: "passthrough" });
  assert.deepEqual(resolveHost("itruckz-pr-12.up.railway.app", R), { kind: "passthrough" });
  assert.deepEqual(resolveHost("eviltruckz.com", R), { kind: "passthrough" });
  assert.deepEqual(resolveHost("", R), { kind: "passthrough" });
});

test("المسار الداخلي", () => {
  assert.equal(internalPath({ kind: "tenant", slug: "karak" }, "/"), "/t/karak");
  assert.equal(internalPath({ kind: "tenant", slug: "karak" }, "/kitchen"), "/t/karak/kitchen");
  assert.equal(internalPath({ kind: "platform" }, "/tenants"), "/platform/tenants");
  assert.equal(internalPath({ kind: "platform" }, "/terms"), null); // الشروط والخصوصية مشتركة
  assert.equal(internalPath({ kind: "platform" }, "/privacy"), null);
  assert.equal(internalPath({ kind: "marketing" }, "/"), null);
  assert.ok(isInternalPath("/t/other"));
  assert.ok(isInternalPath("/platform"));
  assert.ok(!isInternalPath("/tea"));
});
