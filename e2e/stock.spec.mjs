import { execFileSync } from "node:child_process";
import { test, expect, ITEM, countDrawer, openShift, rows, sell, sent } from "./world.mjs";

// العدّات اللي في نفس النص ساعة بتتحسب تصليح لأول عدّ، فالبداية بنرجّعها 5 ساعات لورا. الدفتر مقفول، فبنقفل حارسه لحظة
const yesterday = (tenant) => execFileSync("psql", [process.env.DB_URL, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", ["stock_moves", "stock_counts"].map((t) =>
  `alter table public.${t} disable trigger user; update public.${t} set at = at - interval '5 hours' where tenant_id = '${tenant}'; alter table public.${t} enable trigger user;`).join(" ")
  + ` update public.stock_items set counting_since = counting_since - interval '6 hours' where tenant_id = '${tenant}'`]);

test("البضاعة: مقفولة = ولا كلمة. تشتغل ← بيع ← عدّ مع التقفيل ← الناقص يوصل للمالك بس", async ({ t, as }) => {
  test.slow();
  const runner = await as("runner", { path: "/shift" });
  await openShift(runner, 50);
  await expect(runner.getByText("الوردية شغّالة")).toBeVisible();
  await expect(runner.locator("main")).not.toContainText("بضاعة");

  // المالك يشغّلها: صنف واحد، وأول عدّ
  const owner = await as("owner");
  await owner.getByRole("link", { name: /البضاعة/ }).click();
  await owner.getByRole("button", { name: "ابدأ بأول صنف" }).click();
  await owner.getByLabel("وش اسمه؟").fill("أكواب");
  await owner.getByLabel("الباكيت فيه كم حبة؟").fill("50");
  await owner.getByRole("button", { name: `${ITEM}: زوّد` }).click();
  await owner.getByRole("button", { name: "احفظ" }).click();
  await expect(owner.getByText("«أكواب» صار ينعدّ")).toBeVisible();
  await owner.getByRole("button", { name: "عدّ البضاعة" }).click();
  await owner.getByRole("button", { name: "أكواب: عدّ بالـباكيت" }).click();
  await owner.getByLabel("أكواب: كم باكيت").fill("2");
  await owner.getByRole("button", { name: "التالي" }).click();
  await owner.getByRole("button", { name: "العدّ نهائي، احفظ" }).click();
  await expect(owner.getByText("انحفظ العدّ")).toBeVisible();
  yesterday(t.tenant);

  // المندوب: شراء من الدرج، تالف، وبيعتين. وخمس أكواب طلعت من غير تسجيل
  await runner.reload();
  await runner.getByRole("button", { name: "اشتريت بضاعة" }).click();
  await runner.getByLabel("كم باكيت؟").fill("1");
  await runner.getByLabel(/كم دفعت؟/).fill("20");
  await runner.getByRole("button", { name: "سجّل", exact: true }).click();
  await expect(runner.getByText("تسجّل الشراء")).toBeVisible();
  await runner.getByRole("button", { name: "شي تلف" }).click();
  await runner.getByLabel("كم حبة؟").fill("3");
  await runner.getByRole("radio", { name: "انكسر" }).click();
  await runner.getByRole("button", { name: "سجّل", exact: true }).click();
  await expect(runner.getByText("تسجّل التالف")).toBeVisible();
  await runner.goto(`${t.base}/order`);
  await sell(runner, "كاش", { items: 2 });
  await expect(sent(runner)).toBeVisible();

  // التقفيل: 100 + 50 − 3 − 2 = 145، وعدّ 140. ولا رقم يقول له إن فيه ناقص
  await runner.goto(`${t.base}/shift`);
  await countDrawer(runner, 50);
  await runner.getByRole("button", { name: "باقي عدّ البضاعة" }).click();
  await runner.getByRole("button", { name: "أكواب: عدّ بالـباكيت" }).click();
  await runner.getByLabel("أكواب: كم باكيت").fill("2");
  await runner.getByRole("button", { name: "أكواب: عدّ بالـحبة" }).click();
  await runner.getByLabel("أكواب: كم حبة").fill("40");
  await expect(runner.locator("main")).not.toContainText(/145|المفروض|المسجّل|ناقص/);
  await runner.getByRole("button", { name: "التالي" }).click();
  await runner.getByRole("button", { name: "العدّ نهائي، احفظ" }).click();
  await expect(runner.getByText("انحفظ عدّ البضاعة")).toBeVisible();
  await expect(runner.locator("main")).not.toContainText(/145|باقي تعدّ البضاعة/);
  await runner.goto(`${t.base}/stock`, { waitUntil: "commit" });
  await expect(runner).toHaveURL(new RegExp(`${t.base}/order$`));

  await owner.goto(`${t.base}/alerts`);
  await expect(owner.getByText(/ناقص 5 من «أكواب»، حوالي 50/)).toBeVisible();
  await owner.goto(`${t.base}/reports/staff`);
  await expect(owner.getByText("بضاعة ناقصة في ورديته، حوالي")).toBeVisible();
  await owner.goto(`${t.base}/reports/profit`);
  await expect(owner.getByText(/اشتريت بضاعة بـ\s*20/)).toBeVisible();
  expect(await rows(`expenses?tenant_id=eq.${t.tenant}&select=amount`)).toEqual([{ amount: 20 }]);
});
