import { test, expect, rows, sell, sent } from "./world.mjs";

test("السيارة بعد الطلب: يرسل بسرعة، وبعدها يبحث أو يكتب الاسم بنفسه", async ({ t, as }) => {
  const runner = await as("runner");
  await sell(runner, "بعدين");
  await expect(sent(runner)).toBeVisible();
  await runner.getByRole("button", { name: "حدد السيارة" }).click();
  const sheet = runner.getByRole("dialog");
  await sheet.getByLabel("نوع السيارة").fill("camry");
  await sheet.getByRole("button", { name: /^كامري/ }).click();
  await sheet.getByRole("radio", { name: "أبيض" }).click();
  await sheet.getByRole("button", { name: /^احفظ/ }).click();
  await expect(sheet).toBeHidden();

  await runner.goto(`${t.base}/orders`);
  await expect(runner.getByText("كامري أبيض")).toBeVisible();
  await runner.getByRole("button", { name: "عدّل السيارة" }).click();
  await sheet.getByLabel("نوع السيارة").fill("سيارة جدي");
  await sheet.getByRole("button", { name: /اكتبها/ }).click();
  await sheet.getByRole("button", { name: /^احفظ/ }).click();
  await expect(sheet).toBeHidden(); // زر الحفظ نفسه مكتوب عليه اسم السيارة
  await expect(runner.getByText("سيارة جدي أبيض")).toBeVisible();
  expect(await rows(`orders?tenant_id=eq.${t.tenant}&select=car_type,car_color`)).toEqual([{ car_type: "سيارة جدي", car_color: "أبيض" }]);
});

test("المدير: يوصل للموظفين من شاشة الشغل، يغيّر الاسم، ويحط موظف مكان موظف", async ({ t, as }) => {
  const admin = await as("admin", { path: "/orders" });
  await admin.getByRole("link", { name: /الإدارة/ }).click();
  await admin.getByRole("link", { name: "الموظفين", exact: true }).click();
  const row = (name) => admin.getByRole("listitem").filter({ hasText: name });
  await row("سالم").getByRole("button", { name: "غيّر الاسم" }).click();
  await admin.getByLabel("الاسم الجديد").fill("سالم الحربي");
  await admin.getByRole("button", { name: "حفظ" }).click();
  await expect(admin.getByText("سالم الحربي")).toBeVisible();
  await row("سالم الحربي").getByRole("button", { name: "موظف جديد مكانه" }).click();
  await admin.getByLabel("الاسم", { exact: true }).fill("نواف");
  await admin.getByLabel(/رمز الدخول/).fill("7391");
  await admin.getByRole("button", { name: "أضف الموظف" }).click();
  await expect(row("سالم الحربي").getByText("موقوف، ما يدخل")).toBeVisible();
  await expect(row("نواف")).toContainText("مندوب");
  expect(await rows(`memberships?tenant_id=eq.${t.tenant}&role=eq.runner&select=display_name,active&order=created_at`)).toEqual([{ display_name: "سالم الحربي", active: false }, { display_name: "نواف", active: true }]);
});
