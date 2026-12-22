import { test } from "node:test";
import assert from "node:assert/strict";
import { staffPassword, isValidPin, staffEmail, newDeviceToken, hashDeviceToken } from "./pin.ts";
import { toSlug, suggestSlug, slugAlternatives, SLUG_RE } from "./slug.ts";
import { signupSchema, addStaffSchema, otpSchema, orderSchema, cashMovementSchema } from "./validation.ts";
import { cookieDomain, tenantBase, tenantHome, internalPath } from "./host.ts";

const PEPPER = "x".repeat(32);
const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";

test("كلمة مرور الموظف من الـ PIN", () => {
  const a = staffPassword(PEPPER, U1, "1234");
  assert.equal(a, staffPassword(PEPPER, U1, "1234"), "نفس المدخلات = نفس الناتج");
  assert.notEqual(a, staffPassword(PEPPER, U2, "1234"), "نفس الـ PIN لموظف ثاني = كلمة مرور مختلفة");
  assert.notEqual(a, staffPassword(PEPPER, U1, "1235"));
  assert.notEqual(a, staffPassword("y".repeat(32), U1, "1234"), "تغيير السر يغيّر كل كلمات المرور");
  assert.match(a, /^[0-9a-f]{64}$/, "64 حرف (أقل من حد Supabase 72)");
  assert.ok(!a.includes("1234"), "الـ PIN ما يظهر في كلمة المرور");
  assert.throws(() => staffPassword("short", U1, "1234"), "السر القصير مرفوض");
  assert.throws(() => staffPassword(PEPPER, U1, "12a4"), "PIN غلط مرفوض");
});

test("صيغة الـ PIN", () => {
  assert.ok(isValidPin("0000"));
  assert.ok(isValidPin("9876"));
  for (const bad of ["123", "12345", "abcd", "12 4", "١٢٣٤", ""]) assert.ok(!isValidPin(bad), bad);
});

test("إيميل الموظف ومفتاح الجهاز", () => {
  assert.match(staffEmail(U1), /\.invalid$/, "دومين ما يستقبل رسائل");
  const t = newDeviceToken();
  assert.ok(t.length >= 40);
  assert.notEqual(t, newDeviceToken());
  assert.equal(hashDeviceToken(t), hashDeviceToken(t));
  assert.notEqual(hashDeviceToken(t), t);
});

test("اقتراح الرابط من الاسم", () => {
  assert.equal(toSlug("Karak Abu Fahad"), "karak-abu-fahad");
  assert.equal(toSlug("كرك أبو فهد"), "karak-abu-fhd");
  assert.equal(toSlug("قهوة الصباح"), "coffee-alsbah");
  assert.equal(toSlug("  Burger   Time!! "), "burger-time");
  assert.equal(toSlug("عربة ١٢"), "truck-12");
  for (const n of ["كرك أبو فهد", "Burger Time", "عصير طازج جداً من المزرعة إلى الكوب مباشرة"]) {
    assert.match(suggestSlug(n, "truck-1"), SLUG_RE, n);
  }
  assert.equal(suggestSlug("☕", "coffee-123"), "coffee-123", "اسم بدون حروف = الاقتراح الاحتياطي");
  for (const s of slugAlternatives("karak")) assert.match(s, SLUG_RE);
  assert.ok(slugAlternatives("a".repeat(32)).every((s) => SLUG_RE.test(s)));
});

test("التحقق من نموذج التسجيل", () => {
  const ok = signupSchema.safeParse({ businessType: "tea_karak", name: "كرك", slug: "Karak-1", displayName: "أبو فهد", city: "الرياض" });
  assert.ok(!signupSchema.safeParse({ businessType: "tea_karak", name: "كرك", slug: "karak-1", displayName: "أبو فهد" }).success, "المدينة مطلوبة");
  assert.ok(!signupSchema.safeParse({ businessType: "tea_karak", name: "كرك", slug: "karak-1", displayName: "أبو فهد", city: "القاهرة" }).success, "مدينة من القايمة بس");
  assert.ok(ok.success);
  assert.equal(ok.success && ok.data.slug, "karak-1", "الرابط يتحول لحروف صغيرة");
  assert.ok(!signupSchema.safeParse({ businessType: "pizza", name: "كرك", slug: "karak", displayName: "x" }).success);
  assert.ok(!signupSchema.safeParse({ businessType: "coffee", name: "كرك", slug: "-bad", displayName: "x" }).success);
  assert.ok(otpSchema.safeParse({ email: " A@B.com ", token: "123456" }).success);
  assert.ok(!otpSchema.safeParse({ email: "a@b.com", token: "12345" }).success);
});

test("التحقق من إضافة موظف", () => {
  assert.ok(addStaffSchema.safeParse({ displayName: "سالم", role: "admin", truckId: null, pin: "1234" }).success, "الأدمن ما يحتاج عربة");
  assert.ok(!addStaffSchema.safeParse({ displayName: "سالم", role: "runner", truckId: null, pin: "1234" }).success, "المندوب لازم عربة");
  assert.ok(addStaffSchema.safeParse({ displayName: "سالم", role: "kitchen", truckId: U1, pin: "0000" }).success);
  assert.ok(!addStaffSchema.safeParse({ displayName: "سالم", role: "owner", truckId: null, pin: "1234" }).success, "ما ينفع نضيف مالك");
});

test("دومين الكوكي", () => {
  assert.equal(cookieDomain("itruckz.com", "itruckz.com"), ".itruckz.com");
  assert.equal(cookieDomain("karak.itruckz.com", "itruckz.com"), ".itruckz.com");
  assert.equal(cookieDomain("itruckz-production.up.railway.app", "itruckz.com"), undefined);
  assert.equal(cookieDomain("localhost:3000", "localhost:3000"), undefined);
  assert.equal(cookieDomain("eviltruckz.com", "itruckz.com"), undefined);
});

test("روابط العربة حسب الدومين", () => {
  assert.equal(tenantBase("karak.itruckz.com", "itruckz.com", "karak"), "");
  assert.equal(tenantBase("itruckz-production.up.railway.app", "itruckz.com", "karak"), "/t/karak");
  assert.equal(tenantHome("itruckz.com", "itruckz.com", "karak"), "https://karak.itruckz.com/");
  assert.equal(tenantHome("app.itruckz.com", "itruckz.com", "karak"), "https://karak.itruckz.com/");
  assert.equal(tenantHome("karak.itruckz.com", "itruckz.com", "karak"), "/");
  assert.equal(tenantHome("itruckz-production.up.railway.app", "itruckz.com", "karak"), "/t/karak");
});

test("صفحات الدخول مشتركة على app", () => {
  assert.equal(internalPath({ kind: "platform" }, "/login"), null);
  assert.equal(internalPath({ kind: "platform" }, "/signup"), null);
  assert.equal(internalPath({ kind: "platform" }, "/loginx"), null); // أي حاجة تانية على app: 404 من الـ proxy
  assert.equal(internalPath({ kind: "tenant", slug: "karak" }, "/login"), "/t/karak/login", "على رابط العربة: صفحة دخول العربة");
});

test("الرجوع من الإيميل: مسار آمن وعلى كل الدومينات", async () => {
  const { safeNext } = await import("./host.ts");
  assert.equal(safeNext("/t/karak"), "/t/karak");
  assert.equal(safeNext("/"), "/");
  for (const bad of ["//evil.com", "https://evil.com", "/\\evil.com", "", null, undefined]) assert.equal(safeNext(bad), null, String(bad));
  assert.equal(internalPath({ kind: "tenant", slug: "karak" }, "/auth/callback"), null, "على رابط العربة ما يتحول لـ /t/karak/auth");
  assert.equal(internalPath({ kind: "platform" }, "/auth/callback"), null);
});

test("أصل الموقع ورا Railway", async () => {
  const { publicOrigin } = await import("./host.ts");
  const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
  assert.equal(publicOrigin(h({ host: "0.0.0.0:8080", "x-forwarded-host": "itruckz-production.up.railway.app", "x-forwarded-proto": "https" })), "https://itruckz-production.up.railway.app");
  assert.equal(publicOrigin(h({ host: "karak.itruckz.com" })), "https://karak.itruckz.com");
  assert.equal(publicOrigin(h({ host: "localhost:3007" })), "http://localhost:3007");
  assert.equal(publicOrigin(h({ "x-forwarded-host": "a.com, b.com", "x-forwarded-proto": "https,http" })), "https://a.com");
});

test("المنيو: السعر والأرقام العربية", async () => {
  const { productSchema, normalizeNumber } = await import("./validation.ts");
  assert.equal(normalizeNumber("١٢٫٥"), "12.5");
  assert.equal(normalizeNumber("7,25"), "7.25");
  assert.equal(normalizeNumber("1.2.3"), "1.23", "فاصلة عشرية وحدة");
  assert.equal(normalizeNumber("5."), "5.", "يسيب الفاصلة وهو بيكتب");
  const ok = productSchema.safeParse({ id: null, name: "كرك", price: "3.456", cost: "1", categoryId: null, active: true });
  assert.ok(ok.success);
  assert.equal(ok.success && ok.data.price, 3.46, "السعر يتقرّب لهللتين");
  assert.ok(!productSchema.safeParse({ id: null, name: "كرك", price: "-1", cost: "0", categoryId: null, active: true }).success, "سعر بالسالب مرفوض");
  assert.ok(!productSchema.safeParse({ id: null, name: "", price: "3", cost: "0", categoryId: null, active: true }).success, "منتج بدون اسم مرفوض");
  assert.ok(!productSchema.safeParse({ id: null, name: "كرك", price: "abc", cost: "0", categoryId: null, active: true }).success, "سعر مش رقم مرفوض");
});

test("الطلب: التحقق قبل الإرسال", async () => {
  const { orderSchema } = await import("./validation.ts");
  const base = { id: U1, truckId: U2, paymentMethod: "cash", bankAccountId: null, items: [{ productId: U1, qty: 2, sugar: "extra", note: "" }] };
  const ok = orderSchema.safeParse({ ...base, plate: " ابج 1234 ", carType: "كامري", carColor: "", phone: "" });
  assert.ok(ok.success);
  assert.equal(ok.success && ok.data.carColor, undefined, "الخانات الفاضية تتشال");
  assert.ok(!orderSchema.safeParse({ ...base, items: [] }).success, "السلة الفاضية مرفوضة");
  assert.ok(!orderSchema.safeParse({ ...base, paymentMethod: "transfer" }).success, "التحويل لازم حساب");
  assert.ok(orderSchema.safeParse({ ...base, paymentMethod: "transfer", bankAccountId: U2 }).success);
  assert.ok(!orderSchema.safeParse({ ...base, phone: "05abc" }).success, "الجوال أرقام بس");
  assert.ok(!orderSchema.safeParse({ ...base, items: [{ productId: U1, qty: 0, sugar: null }] }).success, "الكمية 1 على الأقل");
});

test("الطلب: وقت المنيو وإجمالي الجهاز بيوصلوا للسيرفر، والقديم من غيرهم لسه مقبول", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const base = { id, truckId: id, paymentMethod: "cash", bankAccountId: null, items: [{ productId: id, qty: 1, sugar: null, note: "" }] };
  const at = "2026-12-21T10:00:00.000Z";
  const r = orderSchema.safeParse({ ...base, menuAt: at, sentAt: at, clientTotal: 10.5 });
  assert.ok(r.success);
  assert.deepEqual([r.data.menuAt, r.data.sentAt, r.data.clientTotal], [at, at, 10.5]);
  assert.ok(orderSchema.safeParse(base).success, "طلب محفوظ على جهاز قبل التحديث");
  assert.ok(!orderSchema.safeParse({ ...base, clientTotal: -1 }).success);
});

test("الطلب بيشيل رقم الجهاز المتسلسل وعلامة بدون نت", () => {
  const base = { id: crypto.randomUUID(), truckId: crypto.randomUUID(), items: [{ productId: crypto.randomUUID(), qty: 1, sugar: null }], paymentMethod: "cash", bankAccountId: null };
  const dev = crypto.randomUUID();
  const r = orderSchema.safeParse({ ...base, offline: true, deviceId: dev, deviceSeq: 7 });
  assert.ok(r.success, JSON.stringify(r.error?.issues));
  assert.deepEqual([r.data.offline, r.data.deviceId, r.data.deviceSeq], [true, dev, 7]);
  assert.ok(!orderSchema.safeParse({ ...base, deviceSeq: 0 }).success);
  assert.ok(!orderSchema.safeParse({ ...base, deviceSeq: 1.5 }).success);
});

test("حركة الدرج: المصروف لازم له نوع، والمبلغ أكبر من صفر", () => {
  const shiftId = crypto.randomUUID();
  assert.ok(cashMovementSchema.safeParse({ shiftId, kind: "expense", amount: "20", category: "gas", note: "غاز" }).success);
  assert.ok(!cashMovementSchema.safeParse({ shiftId, kind: "expense", amount: "20", category: null }).success);
  assert.ok(cashMovementSchema.safeParse({ shiftId, kind: "in", amount: "20", category: null }).success);
  assert.ok(!cashMovementSchema.safeParse({ shiftId, kind: "in", amount: "0", category: null }).success);
  assert.ok(!cashMovementSchema.safeParse({ shiftId, kind: "in", amount: "-5", category: null }).success);
  assert.ok(!cashMovementSchema.safeParse({ shiftId, kind: "handover", amount: "5", category: null }).success, "التسليم له طريق برمز");
});

test("الاختيارات والخصم والدفع المقسوم: التحقق قبل الإرسال", async () => {
  const { optionGroupSchema, discountSchema, paymentPartsSchema, editOrderSchema, rejectedSchema } = await import("./validation.ts");
  const base = { id: U1, truckId: U2, paymentMethod: "cash", bankAccountId: null, items: [{ productId: U1, qty: 1, options: [U1, U2] }] };
  const off = { kind: "percent", value: "10.00", reason: "عميل دائم" };
  const parts = [{ id: U1, method: "cash", amount: "10.50", bankAccountId: null }, { id: U2, method: "transfer", amount: "19.20", bankAccountId: U1 }];
  assert.ok(orderSchema.safeParse({ ...base, discount: off, parts }).success);
  assert.ok(!discountSchema.safeParse({ ...off, reason: " " }).success, "الخصم لازم سبب");
  assert.ok(!discountSchema.safeParse({ ...off, value: "-5" }).success);
  assert.ok(!paymentPartsSchema.safeParse([{ ...parts[1], bankAccountId: null }]).success, "التحويل لازم حساب");
  assert.ok(!paymentPartsSchema.safeParse([{ ...parts[0], amount: "10.555" }]).success, "هللتين بس");
  assert.ok(!paymentPartsSchema.safeParse([]).success);
  assert.ok(editOrderSchema.safeParse({ changes: [{ itemId: U1, qty: 0 }, { id: U2, productId: U1, qty: 1, options: [], note: "" }], reason: "" }).success);
  assert.ok(rejectedSchema.safeParse({ ...base, discount: { kind: "x" }, clientTotal: 5 }).success, "الطلب المرفوض يوصل للمدير حتى لو خصمه مكسور");
  const group = { id: null, name: "الحجم", min: 1, max: 1, ask: true, options: [{ id: null, name: "كبير", price: "3", cost: "1" }], productIds: [U1] };
  assert.ok(optionGroupSchema.safeParse(group).success);
  assert.ok(!optionGroupSchema.safeParse({ ...group, min: 2 }).success, "المطلوب أكتر من الموجود");
  assert.ok(!optionGroupSchema.safeParse({ ...group, ask: false }).success, "اللي بيتحدد لوحده لازم مجاني");
});
