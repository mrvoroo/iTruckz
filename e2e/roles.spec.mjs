import { test, expect, countDrawer, openCart, payWith, rpc, sell, sent, dismiss, openShift, pinLogin, linkDevice, rows, newTruck, signInBrowser, PIN, ITEM } from "./world.mjs";

test("المندوب: رمز غلط، وردية إجبارية، بيع بكل الطرق، عدّ أعمى، والعجز يوصل المالك", async ({ t, as, page, context }) => {
  await linkDevice(context, t);
  await pinLogin(page, t, "runner", "0000");
  await expect(page.getByText("الرمز غلط")).toBeVisible();
  for (const d of PIN) await page.getByRole("button", { name: d, exact: true }).click();
  await page.waitForURL(`**${t.base}/order`);

  // كاش من غير وردية: تتفتح في مكانها والبيع يكمل لوحده
  await sell(page, "كاش", { plate: "أ ب ج 1234" });
  await openShift(page.getByRole("dialog"), 100);
  await expect(sent(page)).toContainText("#1");
  await dismiss(page, sent(page));
  await sell(page, "شبكة", { items: 2 });
  await dismiss(page, sent(page));
  await sell(page, "بعدين");
  await expect(sent(page)).toContainText("#3");

  await page.getByRole("link", { name: "الطلبات", exact: true }).click();
  await page.waitForURL(`**${t.base}/orders`);
  await page.getByRole("button", { name: "ادفع" }).click();
  await payWith(page, "كاش");
  await page.getByRole("button", { name: /^اندفع/ }).click();
  await expect(page.getByRole("button", { name: "ادفع" })).toHaveCount(0);

  // الدرج 120: المندوب ما يشوفش الرقم قبل العدّ، ولا يوصل للتقارير
  await page.goto(`${t.base}/shift`);
  await expect(page.getByText("الوردية شغّالة")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/المفروض|120/);
  for (const p of ["reports", "menu", "staff", "alerts", "settings", "activity", "expenses", "bank", "trucks", "stock"]) {
    await page.goto(`${t.base}/${p}`, { waitUntil: "commit" }); // بيتحوّل قبل ما الصفحة تكمّل، فانتظار load بيتقطع أحياناً
    await expect(page, p).toHaveURL(new RegExp(`${t.base}/order$`));
  }

  // ياخد 20 ويقفّل، وجهاز الشبكة طالع 5 أقل من المسجل (20)
  await page.goto(`${t.base}/shift`);
  await countDrawer(page, 100, 15);
  await expect(page.getByText("الوردية تقفّلت")).toBeVisible();
  await expect(page.getByText(/عجز\s*20/).first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/الشبكة|عجز\s*5/); // فرق الشبكة للإدارة بس

  const owner = await as("owner", { path: "/alerts" });
  await expect(owner.getByText(/عجز\s*20/).first()).toBeVisible();
  await expect(owner.getByText(/الشبكة ناقصة\s*5/).first()).toBeVisible();
  const [s] = await rows(`shifts?tenant_id=eq.${t.tenant}&select=expected_cash,counted_cash,counted_card`);
  expect(s).toEqual({ expected_cash: 120, counted_cash: 100, counted_card: 15 });
});

test("المندوب: إضافة بسعر، وخصم كبير برمز المدير بس، ودفع مقسوم", async ({ t, as }) => {
  await rpc("save_option_group", { p_tenant: t.tenant, p_group: { name: "إضافات", min_pick: 0, max_pick: 2, ask: true, products: [t.product], options: [{ name: "جبن", price: 2, cost: 1 }] } }, t.token);
  const page = await as("runner");
  await page.getByRole("button", { name: new RegExp(`^${ITEM}`) }).click();
  await page.getByRole("checkbox", { name: /جبن/ }).click();
  await page.getByRole("button", { name: /^أضف/ }).click();
  await openCart(page);
  await page.getByRole("button", { name: "أضف خصم" }).click();
  await page.getByLabel("نسبة الخصم").fill("50");
  await page.getByLabel("سبب الخصم").fill("عميل دايم");
  const apply = page.getByRole("button", { name: "طبّق الخصم" });
  await expect(apply).toBeDisabled(); // أكبر من حدّه: لازم المدير
  await page.getByLabel(/^رمز/).fill("0000");
  await apply.click();
  await expect(page.getByRole("alert").filter({ hasText: /رمز/ })).toBeVisible();
  await page.getByLabel(/^رمز/).fill(PIN);
  await apply.click();
  await expect(apply).toHaveCount(0);
  await page.getByRole("button", { name: /^أرسل/ }).click();
  await expect(sent(page)).toContainText(/ 6(\.00)? /);

  await page.goto(`${t.base}/orders`);
  await page.getByRole("button", { name: "ادفع" }).click();
  await page.getByRole("button", { name: "قسّم الدفع" }).click();
  await page.getByRole("checkbox", { name: "كاش" }).click();
  await page.getByRole("checkbox", { name: "شبكة" }).click();
  await page.getByLabel("مبلغ كاش").fill("2");
  await page.getByRole("button", { name: /^اندفع/ }).click();
  await openShift(page.getByRole("dialog").filter({ has: page.getByLabel(/كم كاش البداية/) }), 0);
  await expect(page.getByRole("button", { name: "ادفع" })).toHaveCount(0);

  const [o] = await rows(`orders?tenant_id=eq.${t.tenant}&select=subtotal,discount_amount,total,payment_status`);
  expect(o).toEqual({ subtotal: 12, discount_amount: 6, total: 6, payment_status: "paid" });
  expect(await rows(`payments?tenant_id=eq.${t.tenant}&select=method,amount&order=amount`)).toEqual([{ method: "cash", amount: 2 }, { method: "card", amount: 4 }]);
  const [d] = await rows(`order_discounts?tenant_id=eq.${t.tenant}&select=given_by,approved_by`);
  expect(d).toEqual({ given_by: t.staff.runner.id, approved_by: t.staff.admin.id });
});

test("المطبخ: الطلب يوصل لحظياً، ويتجهز، وما يقدرش يقبض ولا يلغي", async ({ t, as }) => {
  const kitchen = await as("kitchen");
  await kitchen.waitForURL(`**${t.base}/kitchen`);
  await kitchen.getByRole("button", { name: "ابدأ الشغل" }).click();
  await expect(kitchen.getByText("ما فيه طلبات جديدة")).toBeVisible();

  const runner = await as("runner");
  await sell(runner, "بعدين");
  await expect(sent(runner)).toBeVisible();
  // من غير تحديث للصفحة
  await kitchen.getByRole("button", { name: "ابدأ التجهيز" }).click({ timeout: 8_000 }); // أقل من التحديث الاحتياطي (30 ثانية)
  await kitchen.getByRole("button", { name: "جاهز" }).click();
  await expect(kitchen.getByText("ينتظر المندوب يسلّمه")).toBeVisible();
  await expect(kitchen.getByText("ر.س")).toHaveCount(0);

  await kitchen.goto(`${t.base}/order`, { waitUntil: "commit" });
  await expect(kitchen).toHaveURL(new RegExp("/kitchen$"));
  await kitchen.goto(`${t.base}/shift`, { waitUntil: "commit" });
  await expect(kitchen).toHaveURL(new RegExp("/kitchen$"));

  // من غير دفع مفيش تسليم
  await runner.goto(`${t.base}/orders`);
  await expect(runner.getByRole("button", { name: "تم التسليم" })).toBeDisabled();
});

test("المطبخ مفتوح ساعات: بعد ما التوكن يتجدد الطلبات لسه بتوصل لحظياً", async ({ as }) => {
  const kitchen = await as("kitchen");
  const tokens = [];
  kitchen.on("websocket", (w) => w.on("framesent", ({ payload }) => { const x = String(payload).match(/"access_token":"([^"]+)"/); if (x) tokens.push(x[1]); }));
  await kitchen.clock.install();
  await kitchen.reload();
  await kitchen.getByRole("button", { name: "ابدأ الشغل" }).click();
  await expect.poll(() => tokens.length).toBeGreaterThan(0); // الاشتراك نفسه بتوكن الموظف، مش كزائر
  const runner = await as("runner");
  await kitchen.clock.fastForward("59:30"); // التوكن عمره ساعة
  await expect.poll(() => new Set(tokens).size, { timeout: 40_000 }).toBeGreaterThan(1);
  await sell(runner, "بعدين");
  await expect(sent(runner)).toBeVisible();
  await kitchen.getByRole("button", { name: "ابدأ التجهيز" }).click({ timeout: 8_000 });
});

test("الأدمن: يلغي طلب مدفوع ويرجّع الفلوس، وما يوصلش لإعدادات المالك", async ({ t, as }) => {
  const runner = await as("runner");
  await sell(runner, "كاش");
  await openShift(runner.getByRole("dialog"), 0);
  await expect(sent(runner)).toBeVisible();
  // المندوب نفسه مالوش زرار إلغاء على المدفوع
  await runner.goto(`${t.base}/orders`);
  await expect(runner.getByRole("button", { name: "يتجهز" })).toBeVisible();
  await expect(runner.getByRole("button", { name: "إلغاء الطلب" })).toHaveCount(0);

  const admin = await as("admin", { path: "/orders" });
  await admin.getByRole("button", { name: "إلغاء الطلب" }).click();
  await admin.getByRole("radio", { name: "إيه، رجّعتها" }).click();
  await admin.getByLabel("سبب الإلغاء").fill("العميل مشي");
  await admin.locator("form").getByRole("button", { name: /إلغاء|الغ|ألغ/ }).click();
  await expect(admin.getByRole("tab", { name: "شغّالة (0)" })).toBeVisible();
  const pays = await rows(`payments?tenant_id=eq.${t.tenant}&select=kind,amount&order=amount.desc`);
  expect(pays).toEqual([{ kind: "sale", amount: 10 }, { kind: "refund", amount: -10 }]);

  for (const p of ["settings", "trucks"]) {
    await admin.goto(`${t.base}/${p}`, { waitUntil: "commit" });
    await expect(admin, p).toHaveURL(new RegExp(`${t.base}$`));
  }
  await admin.goto(`${t.base}/staff`);
  await expect(admin.getByRole("listitem").filter({ hasText: "المالك" }).getByRole("button")).toHaveCount(0);
});

test("المالك يوقف الموظف: جلسته تقف في نفس اللحظة", async ({ t, as }) => {
  const runner = await as("runner");
  const owner = await as("owner", { path: "/staff" });
  await owner.getByRole("listitem").filter({ hasText: "سالم" }).getByRole("button", { name: "أوقف الموظف" }).click();
  await expect(owner.getByText("موقوف")).toBeVisible();
  await sell(runner, "بعدين"); // الشاشة لسه مفتوحة قدامه
  await expect(sent(runner)).toHaveCount(0);
  await runner.goto(`${t.base}/orders`);
  await expect(runner.getByRole("button", { name: /ماجد/ })).toBeVisible(); // رجع لأسماء الموظفين لوحده
  await expect(runner.getByRole("tab", { name: /شغّالة/ })).toHaveCount(0);
  await expect(runner.getByRole("button", { name: /سالم/ })).toHaveCount(0);
  expect(await rows(`orders?tenant_id=eq.${t.tenant}&select=id`)).toEqual([]);
});

test("الغريب: من غير دخول، ومالك عربة تانية، وجهاز ملغي", async ({ t, page, browser, contextOptions }) => {
  const pages = ["", "/order", "/orders", "/kitchen", "/shift", "/reports", "/menu", "/staff", "/alerts", "/settings", "/activity", "/expenses", "/bank", "/trucks", "/stock"];
  const blocked = async (p) => {
    for (const x of pages) {
      await p.goto(t.base + x, { waitUntil: "commit" });
      await expect(p.getByRole("heading", { name: "دخول صاحب العربة" }), x || "/").toBeVisible();
      await expect(p.locator("body"), x || "/").not.toContainText(ITEM);
    }
  };
  await blocked(page);

  const other = await newTruck();
  const c = await browser.newContext(contextOptions);
  await signInBrowser(c, other.owner);
  await blocked(await c.newPage());
  await c.close();

  await fetch(`${process.env.API_URL}/rest/v1/devices?id=eq.${t.device}`, { method: "PATCH", headers: { apikey: process.env.SERVICE_ROLE_KEY, authorization: `Bearer ${t.token}`, "content-type": "application/json" }, body: JSON.stringify({ revoked_at: new Date().toISOString() }) });
  await linkDevice(page.context(), t);
  await page.goto(t.base);
  await expect(page.getByRole("heading", { name: "دخول صاحب العربة" })).toBeVisible();
  await expect(page.getByText("سالم")).toHaveCount(0);
});
