import { test, expect, sell, sent, saved, dismiss, openShift, rows, offlineBar, uploadBar } from "./world.mjs";

const orders = (t) => rows(`orders?tenant_id=eq.${t.tenant}&select=id,total,number,payment_status&order=number`);

test("بدون نت: 6 طلبات، تحديث، قفل التبويب وفتحه، والنت يرجع ← العدد والفلوس بالظبط", async ({ t, as, browserName }) => {
  test.slow();
  // محاكاة قطع النت في WebKit بتقفل الـ service worker كمان، فالتحديث وفتح تبويب من غير نت بيتجربوا هناك على آيفون حقيقي بس
  const canReopen = browserName !== "webkit";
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
  await expect(offlineBar(page)).toBeVisible();
  for (let i = 1; i <= 3; i++) { await sell(page, "كاش"); await dismiss(page, saved(page)); }
  if (canReopen) await page.reload();
  await expect(offlineBar(page)).toBeVisible();
  await sell(page, "شبكة"); await dismiss(page, saved(page));
  await sell(page, "بعدين"); await dismiss(page, saved(page));
  if (canReopen) {
    const url = page.url();
    await page.close();
    page = await context.newPage();
    await page.goto(url);
  }
  await sell(page, "كاش"); await dismiss(page, saved(page));
  await expect(offlineBar(page)).toContainText("6");
  expect(await orders(t)).toHaveLength(1);

  await context.setOffline(false);
  await expect.poll(async () => (await orders(t)).length, { timeout: 30_000 }).toBe(7);
  await expect(offlineBar(page).or(uploadBar(page))).toHaveCount(0);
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
    const body = route.request().postData(); // WebKit ما يورّيش جسم الطلب أحياناً: أول POST بعد الضغط هو الطلب
    if (route.request().method() !== "POST" || (body && !body.includes("deviceCreatedAt")) || dropped) return route.fallback();
    dropped++; await route.fetch(); await route.abort("connectionreset");
  });
  await sell(page, "بعدين");
  await expect(saved(page)).toBeVisible();
  expect(dropped).toBe(1);
  await page.reload(); // الرفع التاني
  await expect(uploadBar(page)).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect(await orders(t)).toHaveLength(1);
});
