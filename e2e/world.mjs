// عربة جديدة لكل اختبار (بيانات بالـ API)، وخطوات الشاشات المشتركة. أي نص أو زرار بيتغير في الواجهة يتعدّل هنا مرة واحدة.
import { test as base, expect } from "@playwright/test";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";

const API = process.env.API_URL, ANON = process.env.ANON_KEY, SERVICE = process.env.SERVICE_ROLE_KEY;
export const ITEM = "صنف الاختبار"; // بـ 10 ر.س
export const PIN = "4821";

async function call(path, { token = SERVICE, method = "POST", body, prefer } = {}) {
  const r = await fetch(API + path, { method, headers: { apikey: token === SERVICE ? SERVICE : ANON, authorization: `Bearer ${token}`, "content-type": "application/json", ...(prefer ? { prefer } : {}) }, body: body && JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${text}`);
  return text ? JSON.parse(text) : null;
}
export const rows = (query, token) => call(`/rest/v1/${query}`, { method: "GET", token });
export const rpc = (name, body, token) => call(`/rest/v1/rpc/${name}`, { body, token });
const insert = (table, body, token) => call(`/rest/v1/${table}`, { body, token, prefer: "return=representation" });

export async function newUser(password = randomBytes(12).toString("hex")) {
  const email = `e2e-${randomUUID()}@test.local`;
  const u = await call("/auth/v1/admin/users", { body: { email, password, email_confirm: true } });
  return { id: u.id, email, password };
}
const signIn = (u) => call("/auth/v1/token?grant_type=password", { token: ANON, body: { email: u.email, password: u.password } });

export const signInToken = async (u) => (await signIn(u)).access_token;

// نفس كوكي @supabase/ssr
export async function signInBrowser(context, user) {
  const value = "base64-" + Buffer.from(JSON.stringify(await signIn(user))).toString("base64url");
  const name = `sb-${new URL(API).hostname.split(".")[0]}-auth-token`;
  const parts = value.match(/.{1,3000}/g);
  await context.addCookies(parts.map((v, i) => ({ name: parts.length > 1 ? `${name}.${i}` : name, value: v, url: "http://localhost:3100" })));
}

/** bare: عربة لسه مسجّلة حالاً: من غير منيو ولا موظفين ولا جهاز */
export async function newTruck({ bare = false } = {}) {
  const owner = await newUser();
  const token = (await signIn(owner)).access_token;
  const slug = "e2e-" + randomBytes(5).toString("hex");
  await rpc("create_tenant", { p_name: "عربة الاختبار", p_slug: slug, p_business_type: "other", p_display_name: "المالك" }, token);
  const [{ id: tenant }] = await rows(`tenants?slug=eq.${slug}&select=id`, token);
  const [{ id: truck }] = await rows(`trucks?tenant_id=eq.${tenant}&select=id`, token);
  if (bare) return { slug, base: `/t/${slug}`, tenant, truck, owner, token };
  await call("/rest/v1/products", { token, prefer: "return=minimal", body: { tenant_id: tenant, name: ITEM, price: 10, cost: 4 } });
  const [{ id: product }] = await rows(`products?tenant_id=eq.${tenant}&name=eq.${encodeURIComponent(ITEM)}&select=id`, token);
  const staff = {};
  for (const [role, name] of [["admin", "ريم"], ["runner", "سالم"], ["kitchen", "ماجد"]]) {
    const u = await newUser();
    const password = createHmac("sha256", process.env.STAFF_PIN_PEPPER).update(`${u.id}:${PIN}`).digest("hex"); // زي src/lib/pin.ts
    await call(`/auth/v1/admin/users/${u.id}`, { method: "PUT", body: { password } });
    const [m] = await insert("memberships", { tenant_id: tenant, user_id: u.id, display_name: name, role, truck_id: role === "admin" ? null : truck }, token);
    staff[role] = { ...u, password, name, membership: m.id };
  }
  const deviceToken = randomBytes(32).toString("base64url");
  const [device] = await insert("devices?select=id", { tenant_id: tenant, truck_id: truck, name: "جوال العربة", token_hash: createHash("sha256").update(deviceToken).digest("hex") }, token);
  return { slug, base: `/t/${slug}`, tenant, truck, product, owner, token, staff, deviceToken, device: device.id };
}

// ---------- خطوات الشاشات ----------
export async function linkDevice(context, t) {
  await context.addCookies([{ name: "itz_device", value: t.deviceToken, url: "http://localhost:3100", httpOnly: true }]);
}
export async function pinLogin(page, t, role, pin = PIN) {
  await page.goto(t.base);
  await page.getByRole("button", { name: new RegExp(t.staff[role].name) }).click();
  for (const d of pin) await page.getByRole("button", { name: d, exact: true }).click();
}
export async function sell(page, method, { items = 1, plate } = {}) {
  if (plate) await page.getByLabel("اللوحة").fill(plate);
  for (let i = 0; i < items; i++) await page.getByRole("button", { name: new RegExp(`^${ITEM}`) }).click();
  await send(page, method);
}
export const openCart = (page) => page.getByRole("button", { name: /السلة والدفع/ }).click();
export const payWith = (page, method) => page.getByRole("radiogroup", { name: "طريقة الدفع" }).getByRole("radio", { name: method, exact: true }).click();
export async function send(page, method) {
  if (method !== "بعدين") { await openCart(page); await payWith(page, method); }
  await page.getByRole("button", { name: /^أرسل/ }).click();
}
export const sent = (page) => page.getByRole("status").filter({ hasText: "وصل المطبخ" });
export const saved = (page) => page.getByRole("status").filter({ hasText: "انحفظ على الجهاز" });
export const offlineBar = (page) => page.getByRole("status").filter({ hasText: "النت مقطوع" });
export const uploadBar = (page) => page.getByRole("status").filter({ hasText: /النت رجع|سجّل دخولك/ });
export async function countDrawer(page, amount, card) {
  await page.getByRole("button", { name: "عدّ وقفّل الوردية" }).click();
  await page.getByLabel("كم طلع؟").fill(String(amount));
  if (card !== undefined) await page.getByLabel("كم إجمالي جهاز الشبكة؟").fill(String(card));
  await page.getByRole("button", { name: "التالي" }).click();
  await page.getByRole("button", { name: "العدّ نهائي، قفّل" }).click();
}
export async function dismiss(page, box) { await expect(box).toBeVisible(); await box.getByRole("button", { name: "إخفاء" }).click(); await expect(box).toBeHidden(); }
export async function openShift(form, amount) {
  await form.getByLabel(/كم كاش البداية/).fill(String(amount));
  await form.getByRole("button", { name: "ابدأ الوردية" }).click();
}

// أي خطأ JS، أو حاجة سياسة المتصفح (CSP) منعتها
export function watch(page, errors, who = "") {
  // Safari بيسجل أي نداء اتلغى عشان الصفحة اتنقلت كأنه خطأ. ده مش خطأ في الموقع
  page.on("pageerror", (e) => { if (!/^\/localhost:\d+\/.* due to access control checks\.$/.test(e.message)) errors.push(`${who}: ${e.message}`); });
  page.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(`${who} مخالفة CSP: ${m.text()}`); });
}

// t = عربة جاهزة · as(role) = صفحة في متصفح لوحده بدور معيّن · أي خطأ JS أو مخالفة CSP بيفشّل الاختبار
export const test = base.extend({
  page: async ({ page }, provide) => {
    const errors = [];
    watch(page, errors);
    await provide(page);
    expect(errors, "أخطاء في الصفحة").toEqual([]);
  },
  t: async ({}, provide) => { await provide(await newTruck()); },
  as: async ({ browser, contextOptions, t }, provide) => {
    const errors = [], open = [];
    await provide(async (role, { path } = {}) => {
      const context = await browser.newContext(contextOptions); open.push(context);
      const page = await context.newPage();
      watch(page, errors, role);
      if (role === "owner") { await signInBrowser(context, t.owner); await page.goto(t.base + (path ?? "")); }
      else if (t.staff[role]) { await linkDevice(context, t); await pinLogin(page, t, role); await expect(page.getByRole("button", { name: "خروج" })).toBeVisible(); if (path) await page.goto(t.base + path); }
      return page;
    });
    await Promise.all(open.map((c) => c.close()));
    expect(errors, "أخطاء في الصفحة").toEqual([]);
  },
});
export { expect };
