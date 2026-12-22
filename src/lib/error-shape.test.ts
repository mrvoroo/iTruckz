import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanCode, cleanScreen, dbReport, tokenUser } from "./error-shape.ts";

const rpc = (body: object | string, status = 400, name = "rpc/pay_order") => dbReport(`https://x.supabase.co/rest/v1/${name}`, status, typeof body === "string" ? body : JSON.stringify(body));

test("الرفض المتوقع ما يتسجلش، والخلل يتسجل بكوده", () => {
  assert.equal(rpc({ code: "P0001", message: "reason_required" }), null);
  assert.equal(rpc({ code: "42501", message: "forbidden" }, 403), null);
  assert.equal(rpc({ message: "JWT expired" }, 401), null);
  assert.deepEqual(rpc({ code: "40P01", message: "deadlock detected" }, 500), { code: "40p01", screen: "pay_order" });
  assert.deepEqual(rpc({ code: "P0001", message: "brand_new_code" }), { code: "brand_new_code", screen: "pay_order" });
  assert.deepEqual(rpc({ code: "42501", message: "permission denied for table orders" }, 403, "orders?select=plate&plate=eq.ABC1234"), { code: "42501", screen: "orders" });
  assert.deepEqual(rpc("<html>502 Bad Gateway</html>", 502), { code: "http_502", screen: "pay_order" });
});

test("ولا لوحة ولا جوال ولا نص يعدّي", () => {
  const r = JSON.stringify(rpc({ code: "23505", message: "duplicate key", details: "Key (plate)=(ABC1234) phone 0501234567 already exists" }, 409, "customers?phone=eq.0501234567"));
  assert.ok(!/ABC1234|0501234567|duplicate/i.test(r), r);
  assert.equal(cleanCode("0501234567"), "unknown");
  assert.equal(cleanScreen("/t/karak/orders/6f1d2c3b-0000-4000-8000-000000000001?plate=ABC1234"), "/t/[slug]/orders/[id]");
  assert.equal(cleanScreen("/t/karak/x/ABC1234"), "/t/[slug]/x/[id]");
  assert.equal(cleanScreen("/t/[slug]/order"), "/t/[slug]/order");
});

test("الدخول: الكود الغلط عادي، والضغط على Supabase أو وقوعه يتسجل", () => {
  const auth = (status: number, body: object) => dbReport("https://x.supabase.co/auth/v1/token?grant_type=password", status, JSON.stringify(body));
  assert.equal(auth(400, { error_code: "invalid_credentials" }), null);
  assert.deepEqual(auth(429, { error_code: "over_request_rate_limit" }), { code: "over_request_rate_limit", screen: "auth/token" });
});

test("المستخدم من التوكن", () => {
  const id = "6f1d2c3b-0000-4000-8000-000000000001";
  assert.equal(tokenUser(`Bearer a.${Buffer.from(JSON.stringify({ sub: id })).toString("base64url")}.c`), id);
  assert.equal(tokenUser("Bearer x"), undefined);
  assert.equal(tokenUser(null), undefined);
});
