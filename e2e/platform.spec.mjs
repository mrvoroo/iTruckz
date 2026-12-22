import { test, expect, newUser, signInBrowser, sell, sent, rows, rpc } from "./world.mjs";
import { createHmac } from "node:crypto";

// كود تطبيق المصادقة (RFC 6238)
function totp(secret, at = Date.now()) {
  const bits = [...secret.replace(/=+$/, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac("sha1", key).update(msg).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("السوبر أدمن: من غير كود المصادقة ولا حاجة، وبعده يوقف العربة ويفعّلها", async ({ t, as, page, context }) => {
  test.slow();
  const dev = await newUser();
  await fetch(`${process.env.API_URL}/rest/v1/platform_admins`, { method: "POST", headers: { apikey: process.env.SERVICE_ROLE_KEY, authorization: `Bearer ${process.env.SERVICE_ROLE_KEY}`, "content-type": "application/json" }, body: JSON.stringify({ user_id: dev.id }) }).then((r) => expect(r.ok).toBe(true));
  await signInBrowser(context, dev);
  for (const p of ["/platform", "/platform/tenants", `/platform/tenants/${t.tenant}`, "/platform/subscriptions"]) {
    await page.goto(p);
    await expect(page.getByRole("heading", { name: "دخول آمن" }), p).toBeVisible();
    await expect(page.locator("body")).not.toContainText(t.slug);
  }
  await page.getByRole("button", { name: "اربط التطبيق" }).click();
  const secret = (await page.locator("button .num").innerText()).trim();
  await page.getByRole("textbox").fill(totp(secret));
  await expect(page.getByRole("heading", { name: "دخول آمن" })).toHaveCount(0);

  // خطأ متصفح في شاشة الطلب، وخطأ دفع من السيرفر: يبانوا في اللوحة من غير نص الخطأ
  const seller = await as("runner", { path: "/order" });
  await seller.evaluate(() => { window.dispatchEvent(new ErrorEvent("error", { error: new TypeError("زبون 0501234567") })); });
  await rpc("log_app_error", { p_code: "40p01", p_screen: "pay_order", p_version: "dev", p_tenant: t.tenant });
  await expect(async () => {
    await page.goto("/platform");
    const mine = page.getByRole("alert").filter({ hasText: "في البيع أو الدفع أو الوردية" });
    await expect(mine).toContainText("40p01 · pay_order", { timeout: 2000 });
    await expect(mine).toContainText(/js_typeerror\.\S+ · \/t\/\[slug\]\/order/, { timeout: 2000 });
  }).toPass();
  await expect(page.locator("body")).not.toContainText("0501234567");

  await page.goto(`/platform/tenants/${t.tenant}`);
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "وقّف" }).click();
  await expect(page.getByRole("button", { name: "رجّعه" })).toBeVisible();
  const owner = await as("owner");
  await expect(owner.getByText("الاشتراك موقوف")).toBeVisible();
  await page.getByRole("button", { name: "رجّعه" }).click();
  await expect(page.getByRole("button", { name: "وقّف" })).toBeVisible();

  await page.getByRole("button", { name: "فعّل اشتراك" }).click();
  await page.getByRole("button", { name: "فعّل", exact: true }).click();
  await expect(page.getByRole("button", { name: "جدّد الاشتراك" })).toBeVisible();
  const [s] = await rows(`subscriptions?tenant_id=eq.${t.tenant}&select=plan,amount`);
  expect(s).toEqual({ plan: "basic", amount: 99 });

  const runner = await as("runner");
  await sell(runner, "بعدين");
  await expect(sent(runner)).toBeVisible();
});

test("المالك العادي ما يشوفش لوحة المطوّر", async ({ t, as }) => {
  const owner = await as("owner");
  await owner.goto("/platform");
  await expect(owner.locator("body")).not.toContainText(t.slug);
  await expect(owner.getByRole("button", { name: "اربط التطبيق" })).toHaveCount(0);
});
