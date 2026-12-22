import { test, expect, sell, sent, dismiss, openShift, rows } from "./world.mjs";

const saved = (page) => page.getByRole("status").filter({ hasText: "اتحفظ على الجهاز" });
const orders = (t) => rows(`orders?tenant_id=eq.${t.tenant}&select=id,total,number,payment_status&order=number`);

test("بدون نت: 6 طلبات، تحديث، قفل التبويب وفتحه، والنت يرجع ← العدد والفلوس بالظبط", async ({ t, as }) => {
  test.slow();
  let page = await as("runner");
  const context = page.context();
  await sell(page, "كاش");
  await openShift(page.getByRole("dialog"), 50);
  await dismiss(page, sent(page));
  // الشاشة لازم تتحفظ على الجهاز قبل ما النت يقطع
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => null));
  await page.reload();
  await expect.poll(() => page.evaluate(async () => !!navigator.serviceWorker.controller && !!(await (await caches.open("itz-pages-v1")).match(location.origin + location.pathname)))).toBe(true);

  await context.setOffline(true);
  await expect(page.getByText(/مفيش نت/).first()).toBeVisible();
  for (let i = 1; i <= 3; i++) { await sell(page, "كاش"); await dismiss(page, saved(page)); }
  await page.reload();
  await expect(page.getByText(/مفيش نت/).first()).toBeVisible();
  await sell(page, "شبكة"); await dismiss(page, saved(page));
  await sell(page, "بعدين"); await dismiss(page, saved(page));
  const url = page.url();
  await page.close();
  page = await context.newPage();
  await page.goto(url);
  await sell(page, "كاش"); await dismiss(page, saved(page));
  await expect(page.getByRole("status").filter({ hasText: "مفيش نت" })).toContainText("6");
  expect(await orders(t)).toHaveLength(1);

  await context.setOffline(false);
  await expect.poll(async () => (await orders(t)).length, { timeout: 30_000 }).toBe(7);
  await expect(page.getByRole("status").filter({ hasText: /مفيش نت|بيرفع/ })).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(1500); // أي رفع مكرر كان هيحصل هنا
  const all = await orders(t);
  expect(all.map((o) => o.number)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  const pays = await rows(`payments?tenant_id=eq.${t.tenant}&select=method,amount,shift_id`);
  expect(pays.filter((p) => p.method === "cash")).toHaveLength(5);
  expect(pays.filter((p) => p.method === "card")).toHaveLength(1);
  expect(new Set(pays.map((p) => p.shift_id)).size).toBe(1);
});

test("النت يقطع في نص الإرسال: الرد يضيع، والطلب ما يتكررش", async ({ t, as }) => {
  const page = await as("runner");
  // السيرفر ياخد الطلب، والجوال ما يوصلوش الرد
  let dropped = 0;
  await page.route("**/order", async (route) => {
    if (route.request().method() !== "POST" || !route.request().postData()?.includes("deviceCreatedAt") || dropped) return route.fallback();
    dropped++; await route.fetch(); await route.abort("connectionreset");
  });
  await sell(page, "بعدين");
  await expect(saved(page)).toBeVisible();
  expect(dropped).toBe(1);
  await page.reload(); // الرفع التاني
  await expect(page.getByRole("status").filter({ hasText: /بيرفع/ })).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect(await orders(t)).toHaveLength(1);
});
