import { test, expect, sent, pinLogin, rows } from "./world.mjs";
import { randomBytes } from "node:crypto";

// أول يوم للمالك: من الإيميل لأول بيعة، من غير أي بيانات جاهزة
test("المالك: يسجّل بالإيميل، يعدّل المنيو، يضيف موظف، يربط الجهاز، ويشوف أول بيعة", async ({ page, browser, contextOptions }) => {
  test.slow();
  const id = randomBytes(5).toString("hex"), email = `owner-${id}@test.local`, slug = `own-${id}`;
  await page.goto("/login");
  await page.getByRole("textbox").first().fill(email);
  await page.locator("form button[type=submit]").click();

  let link;
  await expect(async () => {
    const { messages } = await (await fetch(`${process.env.MAILPIT_URL}/api/v1/search?query=to:${email}`)).json();
    const m = await (await fetch(`${process.env.MAILPIT_URL}/api/v1/message/${messages[0].ID}`)).json();
    link = m.HTML.match(/href="([^"]*verify[^"]*)"/)[1].replaceAll("&amp;", "&");
  }).toPass({ timeout: 15_000 });
  await page.goto(link);
  await page.waitForURL("**/signup");

  await page.getByRole("radio", { name: "شاي وكرك" }).click();
  await page.getByLabel("اسم العربة").fill("كرك الاختبار");
  await page.getByLabel("رابط عربتك").fill(slug);
  await page.getByLabel("المدينة").selectOption("الرياض");
  await page.getByLabel("اسمك").fill("أبو فهد");
  await page.getByRole("button", { name: "افتح عربتي" }).click();
  await page.waitForURL(`**/t/${slug}`);
  await expect(page.getByText("مبيعات اليوم")).toBeVisible();

  // يغيّر سعر صنف من القالب
  await page.goto(`/t/${slug}/menu`);
  const [{ id: tenant }] = await rows(`tenants?slug=eq.${slug}&select=id`);
  const [product] = await rows(`products?tenant_id=eq.${tenant}&name=eq.${encodeURIComponent("شاي عدني")}&select=id,name`);
  await page.getByRole("button", { name: new RegExp(`^${product.name}`) }).click();
  await page.getByLabel("السعر").fill("17.5");
  await page.locator("form").filter({ has: page.getByLabel("السعر") }).locator("button[type=submit]").click();
  await expect(page.getByLabel("السعر")).toHaveCount(0);

  await page.goto(`/t/${slug}/staff`);
  await page.getByLabel("الاسم").fill("سالم");
  await page.getByRole("radio", { name: /مندوب/ }).click();
  await page.getByLabel(/رمز الدخول/).fill("7391");
  await page.getByRole("button", { name: "أضف الموظف" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "سالم" })).toBeVisible();

  // نفس الجوال يبقى جهاز العربة، والمالك يخرج
  await page.goto(`/t/${slug}`);
  await page.getByRole("button", { name: "اربط هذا الجهاز بالعربة" }).click();
  await page.getByRole("button", { name: "اربط", exact: true }).click();
  await expect(page.getByRole("button", { name: "فك الربط" })).toBeVisible();
  const owner = await browser.newContext({ ...contextOptions, storageState: await page.context().storageState() });
  await page.context().clearCookies({ name: /^sb-/ });

  await pinLogin(page, { base: `/t/${slug}`, staff: { runner: { name: "سالم" } } }, "runner", "7391");
  await page.waitForURL("**/order");
  await page.getByRole("button", { name: new RegExp(`^${product.name}.*17.5`) }).click();
  await page.getByRole("button", { name: /السلة/ }).click();
  await page.getByRole("radiogroup", { name: "الدفع" }).getByRole("radio", { name: "شبكة", exact: true }).click();
  await page.getByRole("button", { name: /^أرسل/ }).click();
  await expect(sent(page)).toContainText("17.5");

  const home = await owner.newPage();
  await home.goto(`/t/${slug}`);
  await expect(home.getByRole("region", { name: "اليوم" })).toContainText("17.5");
  await home.goto(`/t/${slug}/reports`);
  await expect(home.locator("main").last()).toContainText("17.5");
  await owner.close();
});
