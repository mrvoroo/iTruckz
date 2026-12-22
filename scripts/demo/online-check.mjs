// بيمشي دورة التجربة اللي في المستند من المتصفح: node scripts/demo/online-check.mjs https://الرابط
// بيبدأ بمسح بيانات التجربة، وبيسيبها ممسوحة في الآخر. مع look بيبص بس من غير ما يغيّر أي حاجة
import { chromium, devices, expect } from "@playwright/test";

const SITE = process.argv[2], T = "/t/karak-demo", PHONE = process.argv.includes("phone");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const errors = [];
const view = PHONE ? devices["Pixel 7"] : { viewport: { width: 1366, height: 800 } };
async function person(name) {
  const c = await browser.newContext({ ...view, defaultBrowserType: undefined, baseURL: SITE, locale: "ar-SA", timezoneId: "Asia/Riyadh" });
  c.setDefaultTimeout(8_000);
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  return p;
}
const enter = async (p, role) => { await p.goto(`/demo/as/${role}`); return p; };
const pin = async (p, name) => { await p.getByRole("button", { name: new RegExp(name) }).click(); for (const d of "1234") await p.getByRole("button", { name: d, exact: true }).click(); await expect(p.getByRole("button", { name: "خروج" })).toBeVisible(); };
const started = Date.now();
const step = (s) => console.log(`✓ ${s} (${Math.round((Date.now() - started) / 1000)} ث)`);
const sent = (p) => p.getByRole("status").filter({ hasText: /وصل المطبخ|انحفظ على الجهاز/ });
const add = async (p, item, opts = []) => {
  await p.getByRole("button", { name: new RegExp(`^${item}(?! زعفران)`) }).first().click();
  if (opts === null) return;
  for (const o of opts) await p.getByRole("dialog").getByRole("checkbox", { name: new RegExp(`^${o}`) }).click();
  await p.getByRole("dialog").getByRole("button", { name: /^أضف/ }).click();
};
const cart = async (p) => { const b = p.getByRole("button", { name: /السلة والدفع/ }); if (await b.isVisible()) await b.click(); };
const pay = (p, m) => p.getByRole("radiogroup", { name: "طريقة الدفع" }).getByRole("radio", { name: m, exact: true }).click();
const discount = async (p, pct, code) => {
  await p.getByRole("button", { name: "أضف خصم" }).click();
  await p.getByLabel("نسبة الخصم").fill(String(pct));
  await p.getByLabel("سبب الخصم").fill("تجربة");
  if (code) await p.getByLabel(/^رمز/).fill(code); else await expect(p.getByLabel(/^رمز/)).toHaveCount(0);
  await p.getByRole("button", { name: "طبّق الخصم" }).click();
};
const send = async (p, total, car) => {
  const b = p.getByRole("button", { name: /^أرسل/ });
  await b.click();
  await expect(sent(p)).toContainText(new RegExp(`(^|\\D)${total}(\\.00)?(\\D|$)`));
  if (car) {
    await p.getByRole("button", { name: "حدد السيارة" }).click(); const sheet = p.getByRole("dialog"); await sheet.getByLabel("نوع السيارة").fill(car);
    await sheet.getByRole("button", { name: new RegExp(`^${car}`) }).click(); await sheet.getByRole("radio", { name: "أبيض" }).click();
    await sheet.getByRole("button", { name: /^احفظ/ }).click(); await expect(sheet).toBeHidden();
  }
  if (await sent(p).count()) await sent(p).getByRole("button", { name: "إخفاء" }).click();
};
const card = (p, n) => p.getByRole("listitem").filter({ has: p.getByText(`#${n}`, { exact: true }) }).first();

let at = "";
try {
  at = "بصة"; const owner = await person("owner");
  if (process.argv.includes("look")) {
    let api; owner.on("request", (r) => { if (r.url().includes("/rest/v1/") && r.headers().apikey) api ??= { url: r.url().split("/rest/v1/")[0], key: r.headers().apikey }; });
    await owner.goto("/demo"); await expect(owner.getByRole("link", { name: "ادخل" })).toHaveCount(6); step("صفحة البداية");
    await enter(owner, "owner");
    await owner.goto(`${T}/staff`); await expect(owner.getByRole("button", { name: "غيّر الاسم" }).first()).toBeVisible(); step("الموظفين: الشاشة الجديدة");
    for (const path of ["stock", "orders", "reports", "alerts"]) { const r = await owner.goto(`${T}/${path}`); expect(r.status()).toBe(200); await expect(owner.getByText("جاري التحميل…")).toHaveCount(0); await expect(owner.locator("main h1, main h2").first()).toBeVisible(); }
    step("البضاعة والطلبات والتقارير والتنبيهات بتفتح");
    if (api) { // من غير دخول: الدالة لازم ترفض (42501)، مش «مش موجودة»
      const r = await fetch(`${api.url}/rest/v1/rpc/set_order_car`, { method: "POST", headers: { apikey: api.key, "content-type": "application/json" }, body: JSON.stringify({ p_order: "00000000-0000-0000-0000-000000000000", p_type: null, p_color: null }) });
      expect(await r.text()).toContain("42501"); step("حفظ السيارة موجود ومقفول على الغريب");
    } else console.log("- حفظ السيارة ما اتفحصش");
    await browser.close(); process.exit(errors.length ? 1 : 0);
  }
  at = "مسح";
  await owner.goto("/demo/reset"); await owner.getByRole("button").click(); await owner.waitForURL("**/demo");
  await expect(owner.getByRole("link", { name: "ادخل" })).toHaveCount(6); step("صفحة البداية والبدء من جديد");

  at = "1"; await enter(owner, "owner"); await owner.goto(`${T}/stock`);
  await owner.getByRole("button", { name: "ابدأ بأول صنف" }).click();
  await owner.getByLabel("وش اسمه؟").fill("خبز برجر"); await owner.getByLabel("الباكيت فيه كم حبة؟").fill("10");
  await owner.getByRole("button", { name: "برجر لحم: زوّد" }).click(); await owner.getByRole("button", { name: "احفظ" }).click();
  await owner.getByRole("button", { name: "عدّ البضاعة" }).click(); await owner.getByRole("button", { name: "خبز برجر: عدّ بالـباكيت" }).click(); await owner.getByLabel("خبز برجر: كم باكيت").fill("3");
  await owner.getByRole("button", { name: "التالي" }).click(); await owner.getByRole("button", { name: "العدّ نهائي، احفظ" }).click();
  await expect(owner.getByText("انحفظ العدّ")).toBeVisible(); step("1. البضاعة");

  at = "2"; const seller = await person("seller"); await enter(seller, "seller"); await pin(seller, "سالم");
  await seller.goto(`${T}/shift`); await seller.getByLabel(/كاش البداية/).fill("200"); await seller.getByRole("button", { name: "ابدأ الوردية" }).click();
  await expect(seller.getByText("الوردية شغّالة")).toBeVisible(); await expect(seller.locator("main")).not.toContainText("المفروض في الدرج"); await expect(seller.locator("main")).not.toContainText("المفروض 0"); step("2. الوردية");

  at = "3"; const kitchen = await person("kitchen"); await enter(kitchen, "kitchen"); await pin(kitchen, "ماجد");
  await kitchen.getByRole("button", { name: "ابدأ الشغل" }).click(); await expect(kitchen.getByText("ما فيه طلبات جديدة")).toBeVisible(); step("3. المطبخ");

  at = "4"; await seller.goto(`${T}/order`);
  await add(seller, "كرك", ["كبير"]); await cart(seller); await pay(seller, "كاش"); await send(seller, 8, "كامري");
  await expect(kitchen.getByRole("button", { name: "ابدأ التجهيز" })).toBeVisible({ timeout: 8000 }); step("   الطلب وصل المطبخ لحظياً");
  await expect(kitchen.getByText(/كامري.*أبيض/)).toBeVisible({ timeout: 8000 }); step("   السيارة بعد الطلب");
  await add(seller, "برجر لحم", ["جبن"]); await cart(seller); await pay(seller, "شبكة"); await send(seller, 27);
  await add(seller, "كرك", ["وسط"]); await add(seller, "كرك", ["وسط"]); await cart(seller); await discount(seller, 10); await pay(seller, "كاش"); await send(seller, 9);
  await add(seller, "برجر لحم"); await cart(seller); await discount(seller, 50, "1234"); await pay(seller, "بعدين"); await send(seller, 12);
  await seller.goto(`${T}/orders`); await card(seller, 4).getByRole("button", { name: "ادفع" }).click(); await seller.getByRole("button", { name: "قسّم الدفع" }).click();
  await seller.getByRole("checkbox", { name: "كاش" }).click(); await seller.getByRole("checkbox", { name: "شبكة" }).click(); await seller.getByLabel("مبلغ كاش").fill("5");
  await seller.getByRole("button", { name: /^اندفع/ }).click(); step("   دفع مقسوم اتبعت"); await expect(seller.getByRole("button", { name: "ادفع" })).toHaveCount(0, { timeout: 20_000 }); step("   دفع مقسوم اتقبل");
  await seller.goto(`${T}/order`); await add(seller, "لاتيه", ["كبير"]); await cart(seller); await pay(seller, "بعدين"); await send(seller, 17);
  await seller.goto(`${T}/orders`); await card(seller, 5).getByRole("button", { name: "عدّل الطلب" }).click();
  await seller.getByRole("dialog").getByRole("button", { name: /^بطاطس/ }).click();
  await seller.getByRole("dialog").getByRole("button", { name: /احفظ/ }).click(); await expect(card(seller, 5)).toContainText("26");
  await card(seller, 5).getByRole("button", { name: "ادفع" }).click(); await pay(seller, "كاش"); await seller.getByRole("button", { name: /^اندفع/ }).click(); step("   دفع طلب 5 اتبعت");
  await expect(seller.getByRole("button", { name: "ادفع" })).toHaveCount(0, { timeout: 20_000 }); step("   دفع طلب 5 اتقبل");
  await seller.goto(`${T}/order`); await add(seller, "موية", null); await cart(seller); await pay(seller, "بعدين"); await send(seller, 2);
  await seller.goto(`${T}/orders`); await card(seller, 6).getByRole("button", { name: "إلغاء الطلب" }).click();
  await seller.getByLabel("سبب الإلغاء").fill("تجربة"); await seller.locator("form").getByRole("button", { name: /إلغاء|الغ|ألغ/ }).click(); await expect(card(seller, 6)).toHaveCount(0); step("4. الطلبات من 1 لـ 6");

  at = "5"; const k1 = kitchen.getByRole("article").filter({ has: kitchen.getByText("#1", { exact: true }) }).first();
  await k1.getByRole("button", { name: "ابدأ التجهيز" }).click(); await k1.getByRole("button", { name: "جاهز" }).click();
  await card(seller, 1).getByRole("button", { name: /التسليم/ }).click(); await expect(card(seller, 1)).toHaveCount(0); step("5. التجهيز والتسليم");

  at = "6"; await seller.goto(`${T}/order`); await seller.evaluate(() => navigator.serviceWorker.ready.then(() => null)); await seller.reload(); await seller.waitForTimeout(2000);
  await seller.context().setOffline(true); await expect(seller.getByRole("status").filter({ hasText: "النت مقطوع" })).toBeVisible();
  await add(seller, "شاي أحمر", null); await cart(seller); await pay(seller, "شبكة"); await send(seller, 3);
  await seller.context().setOffline(false); await expect(kitchen.getByText("شاي أحمر")).toHaveCount(1, { timeout: 40_000 }); step("6. النت يقطع ويرجع");

  at = "7"; await seller.goto(`${T}/shift`); await seller.getByRole("button", { name: "مصروف" }).click(); await seller.getByRole("radio", { name: "بضاعة" }).or(seller.getByRole("radio")).first().click(); await seller.getByLabel("المبلغ").fill("15");
  await seller.getByLabel("ملاحظة").fill("ثلج"); await seller.getByRole("button", { name: "سجّل", exact: true }).click(); await expect(seller.locator("main")).toContainText("15");
  await seller.getByRole("button", { name: "شي تلف" }).click(); await seller.getByLabel("كم حبة؟").fill("1"); await seller.getByRole("radio", { name: "خرب" }).click(); await seller.getByRole("button", { name: "سجّل", exact: true }).click(); await expect(seller.getByText("تسجّل التالف")).toBeVisible();
  const manager = await person("manager"); await enter(manager, "manager"); await pin(manager, "ريم"); await manager.goto(`${T}/orders`); await manager.getByRole("tab", { name: /خلصت/ }).click();
  await card(manager, 1).getByRole("button", { name: "رجّع الفلوس" }).click(); await manager.getByLabel("سبب المرتجع").fill("تجربة"); await manager.locator("form").getByRole("button", { name: "رجّع الفلوس" }).click();
  await expect(card(manager, 1)).toContainText("سبب المرتجع: تجربة"); step("7. مصروف وتالف ومرتجع");

  at = "8"; await seller.goto(`${T}/shift`); await seller.getByRole("button", { name: "عدّ وقفّل الوردية" }).click(); await seller.getByLabel("كم طلع؟").fill("205"); await seller.getByRole("button", { name: "التالي" }).click();
  await expect(seller.locator("main")).not.toContainText("225"); await seller.getByRole("button", { name: "العدّ نهائي، قفّل" }).click(); await expect(seller.getByText(/عجز\s*20/).first()).toBeVisible();
  await seller.getByRole("button", { name: "باقي عدّ البضاعة" }).click(); await seller.getByRole("button", { name: "خبز برجر: عدّ بالـباكيت" }).click();
  await seller.getByLabel("خبز برجر: كم باكيت").fill("2"); await seller.getByRole("button", { name: "خبز برجر: عدّ بالـحبة" }).click(); await seller.getByLabel("خبز برجر: كم حبة").fill("2"); await expect(seller.locator("main")).not.toContainText(/المسجّل|ناقص/);
  await seller.getByRole("button", { name: "التالي" }).click(); await seller.getByRole("button", { name: "العدّ نهائي، احفظ" }).click(); await expect(seller.getByText("انحفظ عدّ البضاعة")).toBeVisible(); step("8. عجز 20 (يعني الدرج 225)");

  at = "9"; await owner.goto(`${T}/alerts`); await expect(owner.getByText(/عجز\s*20/).first()).toBeVisible(); await owner.goto(`${T}/reports`);
  const today = owner.getByRole("link", { name: "اليوم", exact: true }).or(owner.getByRole("button", { name: "اليوم", exact: true })).or(owner.getByRole("tab", { name: "اليوم", exact: true })); if (await today.count()) await today.first().click();
  await expect(owner.locator("main")).toContainText(/(^|\D)77(\D|$)/); step("9. المبيعات 77");
  await manager.goto(`${T}/orders`); await manager.getByRole("link", { name: /الإدارة/ }).click(); await manager.getByRole("link", { name: "الموظفين", exact: true }).click();
  const staff = (name) => manager.getByRole("listitem").filter({ hasText: name }); await staff("ماجد").getByRole("button", { name: "غيّر الاسم" }).click();
  await manager.getByLabel("الاسم الجديد").fill("ماجد الحربي"); await manager.getByRole("button", { name: "حفظ" }).click(); await staff("ماجد الحربي").getByRole("button", { name: "موظف جديد مكانه" }).click();
  await manager.getByLabel("الاسم", { exact: true }).fill("نواف"); await manager.getByLabel(/رمز الدخول/).fill("7391"); await manager.getByRole("button", { name: "أضف الموظف" }).click();
  await expect(staff("ماجد الحربي").getByText("موقوف، ما يدخل")).toBeVisible(); step("   تغيير اسم موظف وواحد مكانه");

  at = "10"; const fresh = await person("new"); await enter(fresh, "new"); const email = `check${Date.now()}@example.com`;
  await fresh.locator("input[type=email]").fill(email); await fresh.locator("form button[type=submit]").click(); await expect(fresh.getByText(email).first()).toBeVisible();
  await fresh.goto("/demo/mail"); await fresh.locator("section").filter({ hasText: email }).getByRole("link", { name: "ادخل من هنا" }).click(); await fresh.waitForURL("**/signup"); step("10. عميل جديد: الرسالة والدخول");

  at = "11"; const dev = await person("developer"); await enter(dev, "developer"); await expect(dev.getByText(/المصادقة/).first()).toBeVisible(); step("11. لوحة المطوّر");
  at = "مسح"; await owner.goto("/demo/reset"); await owner.getByRole("button").click(); await owner.waitForURL("**/demo"); step("البيانات رجعت زي الأول");
  if (errors.length) throw new Error(errors.join("\n"));
} catch (e) {
  console.error(`✗ خطوة ${at}: ${e.message}`);
  for (const c of browser.contexts()) for (const p of c.pages()) console.error(p.url(), (await p.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 700), "| الورقة:", (await p.getByRole("dialog").allInnerTexts().catch(() => [])).join(" / ").replace(/\s+/g, " "));
  let i = 0; for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `/tmp/demo-fail-${i++}.png` }).catch(() => {});
  process.exitCode = 1;
}
await browser.close();
