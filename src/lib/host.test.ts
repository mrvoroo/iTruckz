import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveHost, internalPath, isInternalPath, platformRewrite } from "./host.ts";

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
  assert.equal(internalPath({ kind: "platform" }, "/tenants"), null); // اللوحة من الرابط السري بس
  assert.equal(internalPath({ kind: "platform" }, "/terms"), null); // الشروط والخصوصية مشتركة
  assert.equal(internalPath({ kind: "platform" }, "/privacy"), null);
  assert.equal(internalPath({ kind: "marketing" }, "/"), null);
  assert.ok(isInternalPath("/t/other"));
  assert.ok(isInternalPath("/platform"));
  assert.ok(!isInternalPath("/tea"));
});

test("الرابط السري للوحة المطوّر", () => {
  const S = "k3Jd9-xQ2mZ7pL0aW4vB8nR1";
  assert.equal(platformRewrite(`/${S}`, S), "/platform");
  assert.equal(platformRewrite(`/${S}/tenants/abc`, S), "/platform/tenants/abc");
  assert.equal(platformRewrite(`/${S}x`, S), null);
  assert.equal(platformRewrite("/platform", S), null);
  assert.equal(platformRewrite(`/${S}`, null), null); // من غير سر: مقفولة
  assert.equal(platformRewrite("/short", "short"), null); // سر قصير: مقفولة
});
