import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveHost, internalPath, isInternalPath, platformAccess, platformHome, afterLogin } from "./host.ts";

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
  assert.equal(internalPath({ kind: "platform" }, "/tenants"), null);
  assert.equal(internalPath({ kind: "platform" }, "/terms"), null); // الشروط والخصوصية مشتركة
  assert.equal(internalPath({ kind: "platform" }, "/privacy"), null);
  assert.equal(internalPath({ kind: "marketing" }, "/"), null);
  assert.ok(isInternalPath("/t/other"));
  assert.ok(isInternalPath("/platform"));
  assert.ok(!isInternalPath("/tea"));
});

test("لوحة المطوّر على /platform، ومقفولة على روابط العربات", () => {
  assert.equal(platformAccess({ kind: "marketing" }, "/platform"), "open");
  assert.equal(platformAccess({ kind: "platform" }, "/platform/tenants/abc"), "open");
  assert.equal(platformAccess({ kind: "passthrough" }, "/platform"), "open");
  assert.equal(platformAccess({ kind: "tenant", slug: "karak" }, "/platform"), "blocked");
  assert.equal(platformAccess({ kind: "tenant", slug: "karak" }, "/platform/tenants"), "blocked");
  assert.equal(platformAccess({ kind: "marketing" }, "/platformx"), null);
  assert.equal(platformAccess({ kind: "marketing" }, "/login"), null);
});

test("بيت المطوّر حسب الدومين", () => {
  assert.equal(platformHome("itruckz.com", R), "/platform");
  assert.equal(platformHome("app.itruckz.com", R), "/platform");
  assert.equal(platformHome("itruckz.up.railway.app", R), "/platform");
  assert.equal(platformHome("karak.itruckz.com", R), "https://app.itruckz.com/platform");
});

test("بعد الدخول: كل واحد لمكانه", () => {
  const p = "/platform";
  const go = (admin: boolean, tenant: string | null, next?: string) => afterLogin({ admin, platform: p, tenant, next });
  assert.equal(go(true, null), p, "المطوّر من غير عربة يروح للوحة مش للتسجيل");
  assert.equal(go(true, "/t/karak"), p);
  assert.equal(go(true, "/t/karak", "/t/karak"), "/t/karak", "داخل من رابط عربته: يفضل فيها");
  assert.equal(go(true, null, "/platform/tenants"), "/platform/tenants");
  assert.equal(go(false, "/t/karak"), "/t/karak");
  assert.equal(go(false, "/t/karak", "/t/karak/menu"), "/t/karak/menu");
  assert.equal(go(false, "/t/karak", "/platform"), "/t/karak", "مش مطوّر: اللوحة ما تتذكرش");
  assert.equal(go(false, null), "/signup");
  assert.equal(go(false, null, "/platform"), "/signup");
  assert.equal(go(true, null, "//evil.com"), p);
});
