import { randomUUID } from "node:crypto";
import { test, expect, rows, rpc } from "./world.mjs";

test("المالك يمسح بيانات عميل طلب كده: الهوية تروح والمبيعات تفضل", async ({ t, as }) => {
  const order = (plate, phone) => rpc("place_order", { p_tenant: t.tenant, p_order: { id: randomUUID(), truck_id: t.truck, plate, phone, paid: true, payment_method: "card", items: [{ product_id: t.product, qty: 2 }] } }, t.token);
  const { id } = await order("ERS 11", "0501112223");
  await order("KEEP 22", "0509998887");
  const page = await as("owner");
  await page.getByRole("link", { name: /العملاء/ }).click();
  await expect(page.getByText("KEEP22")).toBeVisible();
  await page.getByLabel("لوحة السيارة أو الجوال").fill("0501112");
  await page.getByRole("button", { name: "ابحث" }).click();
  await expect(page.getByText("KEEP22")).toHaveCount(0);

  // طلبه لسه مفتوح: المندوب محتاج اللوحة
  await page.getByRole("button", { name: "امسح بيانات ERS11" }).click();
  await page.getByRole("button", { name: "امسح نهائياً" }).click();
  await expect(page.getByRole("dialog")).toContainText("العميل له طلب ما خلص");
  for (const to of ["preparing", "ready", "delivered"]) await rpc("advance_order", { p_order: id, p_to: to }, t.token);
  await page.getByRole("button", { name: "امسح نهائياً" }).click();
  await expect(page.getByRole("status").filter({ hasText: "انمسحت بيانات العميل" })).toBeVisible();

  const all = await rows(`orders?tenant_id=eq.${t.tenant}&select=id,plate,phone,total`);
  expect(all.find((o) => o.id === id)).toMatchObject({ plate: null, phone: null });
  expect(all.map((o) => Number(o.total))).toEqual([20, 20]);
  await page.goto(`${t.base}/activity`);
  await expect(page.getByText("مسح بيانات عميل بطلبه")).toBeVisible();
});

test("المدير ما يفتحش شاشة العملاء", async ({ t, as }) => {
  const page = await as("admin", { path: "/customers" });
  await expect(page).toHaveURL(new RegExp(`${t.base}/?$`));
});
