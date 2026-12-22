import { test, expect, ITEM, newTruck, openCart, payWith, rows, send, sent, signInBrowser } from "./world.mjs";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// أقصى عدد دوسات من الرئيسية لأول طلب (المرحلة 8). لو زاد: الشاشة بقت أصعب، ما تزوّدش الرقم من غير سبب
const MAX_TAPS = 9;

test("أول مرة: عربة فاضية ← منيو جاهز ← موظف ← أول طلب، بأقل دوسات", async ({ page, context }) => {
  const t = await newTruck({ bare: true });
  await signInBrowser(context, t.owner);
  const taps = [];
  await context.exposeBinding("__tap", (_, what) => { taps.push(what); });
  await context.addInitScript(() => addEventListener("click", (e) => { if (e.isTrusted) window.__tap((e.target.closest("button,a,input")?.innerText || e.target.id || "").replace(/\s+/g, " ").trim().slice(0, 30)); }, true));

  await page.goto(t.base);
  const start = page.getByRole("region", { name: "ابدأ من هنا" });
  await start.getByRole("link", { name: /المنيو/ }).click();
  await page.getByRole("button", { name: "برجر", exact: true }).click();
  await expect(page.getByText("سعر مثال").first()).toBeVisible();
  await page.getByRole("button", { name: "راجعتها، الأسعار صحيحة" }).click();
  await page.getByRole("link", { name: "الخطوة الجاية: الموظف" }).click();
  await page.waitForURL("**/staff?first=1");
  await page.getByLabel("الاسم").pressSequentially("سالم"); // الخانة مفتوحة لوحدها
  await page.getByLabel(/رمز الدخول/).click();
  await page.getByLabel(/رمز الدخول/).pressSequentially("7391");
  await page.getByRole("button", { name: "أضف الموظف" }).click();
  await page.getByRole("link", { name: "الخطوة الجاية: أول طلب" }).click();
  await page.waitForURL("**/order");
  await page.getByRole("button", { name: /^برجر لحم/ }).click();
  await page.getByRole("button", { name: /^أرسل/ }).click();
  await expect(sent(page)).toContainText("22");
  console.log(`أول طلب في ${taps.length} دوسات: ${taps.join(" ← ")}`);
  expect(taps.length).toBeLessThanOrEqual(MAX_TAPS);

  // خلص الثلاث: الكارت راح لوحده
  await page.goto(t.base);
  await expect(page.getByRole("region", { name: "اليوم" })).toBeVisible();
  await expect(start).toHaveCount(0);
  expect(await rows(`products?tenant_id=eq.${t.tenant}&sample_price=is.true&select=id`)).toEqual([]);
});

test("«ابدأ من هنا»: أسعار المثال تخلّي المنيو ناقص، والقفل يفضل بعد التحديث", async ({ page, context }) => {
  const t = await newTruck({ bare: true });
  await signInBrowser(context, t.owner);
  await page.goto(`${t.base}/menu`);
  await page.getByRole("button", { name: "آيس كريم", exact: true }).click();
  await expect(page.getByText("سعر مثال").first()).toBeVisible();
  // يعدّل سعر واحد: علامته بس اللي تروح
  await page.getByRole("button", { name: /^ميلك شيك/ }).click();
  await page.getByLabel("السعر").fill("17");
  await page.getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(page.getByRole("button", { name: /^ميلك شيك/ })).not.toContainText("سعر مثال");
  await expect(page.getByRole("region", { name: "أسعار مثال" })).toContainText("6");
  await page.goto(t.base);
  const start = page.getByRole("region", { name: "ابدأ من هنا" });
  await expect(start.getByRole("link", { name: /المنيو/ })).toHaveAttribute("aria-current", "step");
  const saved = page.waitForResponse((r) => r.request().method() === "POST"); // الكارت بيختفي قبل ما الحفظ يخلص
  await start.getByRole("button", { name: /اقفل/ }).click();
  await saved;
  await expect(start).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "اليوم" })).toBeVisible();
  await expect(start).toHaveCount(0);
});

test("التدريب: ولا نداء واحد للسيرفر، ولا سطر على الجهاز، ولا طلب في الداتابيز", async ({ t, as }) => {
  const page = await as("runner", { path: "/train" });
  await expect(page.getByText("تدريب، ما ينحسب")).toBeVisible();
  await page.waitForLoadState("networkidle");
  const calls = [];
  page.context().on("request", (r) => calls.push(`${r.method()} ${r.url()}`));
  const done = page.getByRole("status").filter({ hasText: "ما انحفظ ولا انحسب" });
  await page.getByLabel("اللوحة").fill("ح ل م 4821");
  await page.getByRole("button", { name: new RegExp(`^${ITEM}`) }).click();
  await openCart(page);
  await payWith(page, "كاش"); // من غير وردية: التدريب ما يطلبها
  await page.getByRole("button", { name: "أضف خصم" }).click();
  await page.getByLabel("نسبة الخصم").fill("50");
  await page.getByLabel("سبب الخصم").fill("تجربة");
  await page.getByRole("button", { name: "طبّق الخصم" }).click();
  await page.getByRole("button", { name: /^أرسل/ }).click();
  await expect(done).toContainText("5");
  await page.getByRole("button", { name: new RegExp(`^${ITEM}`) }).click();
  await send(page, "بعدين");
  await expect(done).toContainText("10");
  await page.waitForTimeout(1500); // وقت بحث اللوحة وأي رفع في الخلفية
  expect(calls).toEqual([]);
  const stored = await page.evaluate(async () => {
    const dbs = (await indexedDB.databases()).filter((d) => d.name === "itruckz");
    if (!dbs.length) return 0;
    const db = await new Promise((ok) => { const r = indexedDB.open("itruckz"); r.onsuccess = () => ok(r.result); });
    const count = (s) => new Promise((ok) => { const r = db.transaction(s).objectStore(s).count(); r.onsuccess = () => ok(r.result); });
    return (await count("outbox")) + (await count("customers"));
  });
  expect(stored).toBe(0);
  for (const table of ["orders", "customers", "payments"]) expect(await rows(`${table}?tenant_id=eq.${t.tenant}&select=id`), table).toEqual([]);

  // والبيع الحقيقي بعدها شغال من أول رقم
  await page.getByRole("link", { name: "اطلع من التدريب" }).click();
  await page.waitForURL("**/order");
  await page.getByRole("button", { name: new RegExp(`^${ITEM}`) }).click();
  await send(page, "بعدين");
  await expect(sent(page)).toContainText("#1");
});

test("المطبخ: الشاشة ما تنام وترجع بعد الرجوع، والصوت المقفول يبان", async ({ as }) => {
  const page = await as("kitchen");
  await page.addInitScript(() => {
    window.__locks = [];
    Object.defineProperty(navigator, "wakeLock", { value: { request: async () => {
      const l = new EventTarget(); l.released = false; l.release = async () => { l.released = true; l.dispatchEvent(new Event("release")); };
      window.__locks.push(l); return l;
    } } });
    const AC = window.AudioContext; window.AudioContext = class extends AC { constructor() { super(); window.__audio = this; } };
  });
  await page.reload();
  const locks = () => page.evaluate(() => [window.__locks.length, window.__locks.filter((l) => !l.released).length]);
  await expect(page.getByRole("button", { name: "ابدأ الشغل" })).toBeVisible();
  expect(await locks()).toEqual([0, 0]); // قبل «ابدأ الشغل» ما نمنع الشاشة
  await page.getByRole("button", { name: "ابدأ الشغل" }).click();
  await expect.poll(locks).toEqual([1, 1]);
  // راح لتطبيق ثاني: النظام يفك القفل، ولما يرجع نطلبه من جديد
  const visible = (v) => page.evaluate((s) => { Object.defineProperty(document, "visibilityState", { value: s, configurable: true }); if (s === "hidden") window.__locks.at(-1).release(); document.dispatchEvent(new Event("visibilitychange")); }, v);
  await visible("hidden");
  await visible("visible");
  await expect.poll(locks).toEqual([2, 1]);
  await expect(page.getByText("الشاشة ممكن تنام")).toHaveCount(0);

  await expect(page.getByRole("button", { name: "جرّب الصوت" })).toBeVisible();
  const muted = page.getByRole("alert").filter({ hasText: "الصوت مقفول" });
  await expect(muted).toHaveCount(0);
  await page.evaluate(() => window.__audio.suspend());
  await expect(muted).toBeVisible();
  await muted.getByRole("button", { name: "شغّل الصوت" }).click();
  await expect(muted).toHaveCount(0);
});

test("النت يطيح والمستخدم يضغط زر: كلام مفهوم وزر، والشاشة ما تطيح", async ({ as }) => {
  const page = await as("owner", { path: "/bank" });
  await page.getByLabel("اسم البنك").fill("الراجحي");
  await page.getByLabel("رقم الحساب أو الآيبان").fill("SA0380000000608010167519");
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "حفظ", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "تأكد من النت" })).toBeVisible();
  await expect(page.getByLabel("اسم البنك")).toHaveValue("الراجحي");
  await page.context().setOffline(false);
});

// ---------- اللمس والتباين ----------
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const SCREENS = { owner: ["", "/menu", "/staff", "/trucks", "/bank", "/settings", "/expenses", "/alerts", "/activity", "/order", "/orders", "/train", "/stock", "/shift"], runner: ["/order", "/orders", "/shift"], kitchen: ["/kitchen"] };

for (const width of [360, 390, 768]) {
  test(`اللمس والتباين على ${width}: axe نظيف، وكل زر 48px، والصفحة ما تطلع برّا`, async ({ as }, info) => {
    test.skip(info.project.name !== "pixel", "المقاس مكتوب هنا، فمرة وحدة كفاية");
    test.slow();
    const bad = [];
    for (const [role, paths] of Object.entries(SCREENS)) {
      const page = await as(role);
      await page.setViewportSize({ width, height: 844 });
      for (const path of paths) {
        const check = async (name) => {
          await page.waitForTimeout(350); // الحركة تخلص، وإلا التباين يتحسب على نص شفاف
          await page.evaluate(AXE);
          bad.push(...await page.evaluate(async (name) => {
            const out = (await window.axe.run({ resultTypes: ["violations"] })).violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${name} ${v.id}: ${v.nodes[0].html.slice(0, 120)}`);
            if (document.documentElement.scrollWidth > innerWidth) out.push(`${name} أعرض من الشاشة`);
            for (const e of document.querySelectorAll("a, button, input, select, summary")) {
              const r = e.getBoundingClientRect();
              if (!r.width || !r.height || e.closest("p, .sr-only, [aria-hidden=true]")) continue;
              const a = getComputedStyle(e, "::after"); // مساحة لمس زيادة حوالين الزر الصغير
              const grow = a.content !== "none" && a.position === "absolute" ? -2 * Math.min(0, parseFloat(a.top) || 0) : 0;
              if (Math.round(r.height + grow) < 48) out.push(`${name} زر ${Math.round(r.height + grow)}px: ${(e.getAttribute("aria-label") || e.innerText || e.id).slice(0, 30)}`);
            }
            return out;
          }, name));
        };
        await page.goto(page.url().match(/^.*\/t\/[^/]+/)[0] + path);
        await page.waitForLoadState("networkidle");
        const name = `${role}${path || "/"}`;
        await check(name);
        const help = page.getByRole("button", { name: "مساعدة" });
        if (role === "owner" && path === "/order") { await help.click(); await check(`${name} المساعدة`); }
        if (role === "kitchen") { await page.getByRole("button", { name: "ابدأ الشغل" }).click(); await check(`${name} شغّال`); }
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });
}

test("نت بطيء: اللي ينكتب قبل ما الشاشة تصحى يتحسب، والزر يشتغل", async ({ page }) => {
  let wake; const loaded = new Promise((r) => { wake = r; });
  await page.route("**/_next/static/**/*.js*", async (route) => { await loaded; await route.fallback(); });
  await page.goto("/login", { waitUntil: "commit" });
  await page.getByRole("textbox").first().fill("slow@test.local");
  wake();
  await expect(page.locator("form button[type=submit]")).toBeEnabled();
  await expect(page.getByRole("textbox").first()).toHaveValue("slow@test.local");
});
