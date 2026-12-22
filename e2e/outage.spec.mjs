import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { test, expect, linkDevice, pinLogin, sell, sent, saved, dismiss, openShift, rows, offlineBar, uploadBar, watch } from "./world.mjs";

// سيرفر لوحده نوقّعه براحتنا، من غير ما نأثر على باقي الاختبارات
const site = (port) => ({
  proc: null, edge: null,
  async up() {
    await this.stopEdge();
    this.proc = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { cwd: new URL("..", import.meta.url).pathname, stdio: "ignore" });
    await expect.poll(() => fetch(`http://localhost:${port}/api/health`).then((r) => r.status, () => 0), { timeout: 30_000 }).toBeGreaterThan(0);
  },
  // الموقع وقع وبوابة Railway لسه بترد: 502 لكل حاجة، والجوال شايف إن فيه نت
  async down() {
    const gone = new Promise((r) => this.proc.once("exit", r));
    this.proc.kill("SIGKILL"); await gone; this.proc = null;
    this.edge = createServer((_, res) => { res.writeHead(502, { "content-type": "text/html" }); res.end("<h1>Application failed to respond</h1>"); });
    await new Promise((r) => this.edge.listen(port, r));
  },
  async stopEdge() { if (this.edge) { this.edge.closeAllConnections(); await new Promise((r) => this.edge.close(r)); this.edge = null; } },
  async close() { this.proc?.kill("SIGKILL"); await this.stopEdge(); },
});

test("السيرفر يقع 10 دقايق: 5 طلبات تتسجل، ولما يرجع توصل مرة واحدة وبنفس الفلوس", async ({ t, browser, contextOptions }, info) => {
  test.slow();
  const port = 3110 + info.parallelIndex, server = site(port), errors = [];
  const context = await browser.newContext({ ...contextOptions, baseURL: `http://localhost:${port}` });
  try {
    await server.up();
    const page = await context.newPage();
    watch(page, errors);
    // ساعة الجوال: الوقعة بدأت من 10 دقايق وخلصت دلوقتي. بنحرّك التاريخ بس (page.clock بيوقف حركات الشاشة بعد التحديث)
    await context.addInitScript(() => {
      const Real = Date, late = () => (localStorage.getItem("caught-up") ? 0 : 10 * 60_000);
      window.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [Real.now() - late()])); } static now() { return Real.now() - late(); } };
    });
    await linkDevice(context, t);
    await pinLogin(page, t, "runner");
    await expect(page.getByRole("button", { name: "خروج" })).toBeVisible();
    await page.goto(`${t.base}/order`);
    await sell(page, "كاش");
    await openShift(page.getByRole("dialog"), 50);
    await dismiss(page, sent(page));
    // الوردية مفتوحة من بدري (فتحناها بساعة السيرفر، وساعة الجوال متأخرة 10 دقايق)
    execFileSync("psql", [process.env.DB_URL, "-Xqc", `set session_replication_role = replica; update public.shifts set opened_at = opened_at - interval '1 hour' where tenant_id = '${t.tenant}'`]);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => null));
    await page.reload();
    await expect.poll(() => page.evaluate(async () => !!navigator.serviceWorker.controller && !!(await (await caches.open("itz-pages-v1")).match(location.origin + location.pathname)))).toBe(true);

    await server.down();
    await sell(page, "كاش"); await dismiss(page, saved(page));
    await sell(page, "شبكة", { items: 2 }); await dismiss(page, saved(page));
    await page.reload(); // المندوب بيحدّث الصفحة لما يحس إن فيه حاجة
    await expect(page.locator("body")).not.toContainText("Application failed");
    await sell(page, "كاش", { items: 3 }); await dismiss(page, saved(page));
    await page.evaluate(() => localStorage.setItem("caught-up", "1")); // عدّت الـ 10 دقايق
    await sell(page, "بعدين"); await dismiss(page, saved(page));
    await sell(page, "كاش"); await dismiss(page, saved(page));
    expect(await rows(`orders?tenant_id=eq.${t.tenant}&select=id`)).toHaveLength(1);

    await server.up();
    const orders = () => rows(`orders?tenant_id=eq.${t.tenant}&select=number,total,payment_status&order=number`);
    await expect.poll(async () => (await orders()).length, { timeout: 45_000 }).toBe(6); // من غير ما المندوب يعمل حاجة
    await expect(offlineBar(page).or(uploadBar(page))).toHaveCount(0);
    await page.reload();
    await page.waitForTimeout(1500); // أي رفع مكرر كان هيحصل هنا
    expect((await orders()).map((o) => [o.number, Number(o.total), o.payment_status])).toEqual([[1, 10, "paid"], [2, 10, "paid"], [3, 20, "paid"], [4, 30, "paid"], [5, 10, "unpaid"], [6, 10, "paid"]]);
    const pays = await rows(`payments?tenant_id=eq.${t.tenant}&select=method,amount,shift_id`);
    expect(pays.map((p) => `${p.method} ${Number(p.amount)}`).sort()).toEqual(["card 20", "cash 10", "cash 10", "cash 10", "cash 30"]);
    expect(new Set(pays.map((p) => p.shift_id)).size).toBe(1);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
    await server.close();
  }
});
