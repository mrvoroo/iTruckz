import assert from "node:assert/strict";
import { test } from "node:test";
import { contentSecurityPolicy } from "./csp.ts";

const base = { nonce: "abc", supabaseUrl: "https://x.supabase.co", rootDomain: "itruckz.com", https: true, dev: false };
const get = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

test("الموقع المنشور: مفيش سكربت من بره ولا inline من غير nonce ولا eval", () => {
  const scripts = get(contentSecurityPolicy(base), "script-src");
  assert.match(scripts, /'nonce-abc'/);
  assert.doesNotMatch(scripts, /unsafe|https?:|\*/);
});

test("الاتصال بالموقع وSupabase بس (ومعاهم التحديث اللحظي)", () => {
  assert.equal(get(contentSecurityPolicy(base), "connect-src"), "connect-src 'self' https://x.supabase.co wss://x.supabase.co");
});

test("محلي على http: ما نجبرش https", () => {
  assert.doesNotMatch(contentSecurityPolicy({ ...base, https: false }), /upgrade-insecure/);
  assert.equal(get(contentSecurityPolicy({ ...base, rootDomain: "localhost:3000" }), "form-action"), "form-action 'self'");
});
