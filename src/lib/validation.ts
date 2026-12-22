import { z } from "zod";
import { SLUG_RE } from "./slug.ts";
import { PIN_RE } from "./pin.ts";

export const BUSINESS_TYPES = ["coffee", "tea_karak", "juice", "burger", "desserts", "ice_cream", "other"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const emailSchema = z.string().trim().toLowerCase().email("اكتب إيميل صحيح");

export const otpSchema = z.object({
  email: emailSchema,
  token: z.string().trim().regex(/^\d{6}$/, "الكود 6 أرقام"),
});

/** المدن (لقرارات التوسع). «أخرى» للباقي */
export const SAUDI_CITIES = ["الرياض", "جدة", "مكة", "المدينة", "الدمام", "الخبر", "الظهران", "الأحساء", "القطيف", "الجبيل", "الطائف",
  "تبوك", "بريدة", "عنيزة", "حائل", "أبها", "خميس مشيط", "جازان", "نجران", "ينبع", "الباحة", "عرعر", "سكاكا", "أخرى"] as const;
const citySchema = z.enum(SAUDI_CITIES, { message: "اختر المدينة" });

export const signupSchema = z.object({
  businessType: z.enum(BUSINESS_TYPES, { message: "اختر نوع النشاط" }),
  name: z.string().trim().min(2, "اسم العربة حرفين على الأقل").max(80),
  slug: z.string().trim().toLowerCase().regex(SLUG_RE, "الرابط حروف إنجليزية وأرقام وشرطة، من 3 لـ 32 حرف"),
  displayName: z.string().trim().min(1, "اكتب اسمك").max(60),
  city: citySchema,
});

export const STAFF_ROLES = ["admin", "runner", "kitchen"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const pinSchema = z.string().regex(PIN_RE, "الرمز 4 أرقام");

export const addStaffSchema = z
  .object({
    displayName: z.string().trim().min(1, "اكتب اسم الموظف").max(60),
    role: z.enum(STAFF_ROLES, { message: "اختر الدور" }),
    truckId: z.guid().nullable(),
    pin: pinSchema,
  })
  .refine((v) => v.role === "admin" || v.truckId !== null, { message: "اختر العربة", path: ["truckId"] });

export const deviceNameSchema = z.string().trim().min(1, "اكتب اسم للجهاز").max(40);

/** أول رسالة خطأ من zod بشكل بسيط */
export function firstError(e: z.ZodError): string {
  return e.issues[0]?.message ?? "البيانات ناقصة";
}

// ---------- المنيو والعربات ----------
const money = (msg: string) =>
  z.coerce.number({ message: msg }).min(0, msg).max(100000, msg).transform((n) => Math.round(n * 100) / 100);

export const productSchema = z.object({
  id: z.guid().nullable(),
  name: z.string().trim().min(1, "اكتب اسم المنتج").max(80),
  price: money("السعر لازم يكون رقم"),
  cost: money("التكلفة لازم تكون رقم"),
  categoryId: z.guid().nullable(),
  active: z.boolean(),
  /** مجموعات الاختيارات بالترتيب. من غيرها ما تتلمسش */
  groupIds: z.array(z.guid()).max(20).optional(),
});

/** مجموعة اختيارات بأسعارها (حجم، إضافات، سكر) */
export const optionGroupSchema = z
  .object({
    id: z.guid().nullable(),
    name: z.string().trim().min(1, "اكتب اسم المجموعة").max(40),
    min: z.number().int().min(0).max(20),
    max: z.number().int().min(1).max(20),
    ask: z.boolean(),
    options: z.array(z.object({
      id: z.guid().nullable(),
      name: z.string().trim().min(1, "اكتب اسم كل اختيار").max(40),
      price: money("سعر الاختيار لازم يكون رقم"),
      cost: money("التكلفة لازم تكون رقم"),
    })).min(1, "أضف اختيار واحد على الأقل").max(30, "30 اختيار كحد أقصى"),
    productIds: z.array(z.guid()).max(500),
  })
  .refine((g) => g.min <= g.options.length, { message: "عدد الاختيارات أقل من المطلوب" })
  .refine((g) => g.ask || g.min === 0 || g.options[0].price === 0, { message: "أول اختيار يتحدد لحاله، فلازم يكون بدون زيادة في السعر" });

export const categoryNameSchema = z.string().trim().min(1, "اكتب اسم التصنيف").max(40);
export const truckNameSchema = z.string().trim().min(1, "اكتب اسم العربة").max(60);

/** الأرقام العربية (٠-٩) والفاصلة العربية لأرقام إنجليزية عشان خانة السعر تقبل الاتنين */
export function normalizeNumber(s: string): string {
  const clean = s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[٫,]/g, ".").replace(/[^\d.]/g, "");
  const [whole, ...rest] = clean.split(".");
  return rest.length ? `${whole}.${rest.join("")}` : whole; // فاصلة عشرية وحدة بس
}

// ---------- الطلبات ----------
export const SUGAR_LEVELS = ["normal", "extra", "stevia", "none"] as const;
export type Sugar = (typeof SUGAR_LEVELS)[number];
export const PAYMENT_METHODS = ["later", "cash", "card", "transfer"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** جزء من الدفع. المبلغ نص بهللتين («12.50») زي ما الكاشير شافه، والسيرفر بيتأكد إنه مطابق */
export const paymentPartSchema = z
  .object({ id: z.guid().optional(), method: z.enum(["cash", "card", "transfer"]), amount: z.string().regex(/^\d{1,7}\.\d{2}$/, "المبلغ غلط"), bankAccountId: z.guid().nullable() })
  .refine((p) => p.method !== "transfer" || p.bankAccountId !== null, { message: "اختر الحساب اللي تحوّل عليه" });
export type PaymentPart = z.input<typeof paymentPartSchema>;
export const paymentPartsSchema = z.array(paymentPartSchema).min(1, "اختر طريقة الدفع").max(3);

export const discountSchema = z.object({
  kind: z.enum(["percent", "amount"]),
  value: z.string().regex(/^\d{1,6}(\.\d{1,2})?$/, "اكتب الخصم رقم"),
  reason: z.string().trim().min(1, "اكتب سبب الخصم").max(200),
});
export type Discount = z.input<typeof discountSchema>;

/** رمز مدير على خصم لطلب بعينه. maxAmount = المبلغ اللي المدير شافه */
export const approveDiscountSchema = z.object({
  orderId: z.guid(), kind: z.enum(["percent", "amount"]), value: z.string().regex(/^\d{1,6}(\.\d{1,2})?$/),
  maxAmount: z.string().regex(/^\d{1,7}\.\d{2}$/), approverId: z.guid({ message: "اختر المدير" }), pin: z.string().max(4),
});

const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

export const orderSchema = z
  .object({
    id: z.guid(),
    truckId: z.guid(),
    plate: optText(16),
    carType: optText(30),
    carColor: optText(20),
    phone: z.string().trim().regex(/^\+?\d{7,15}$/, "رقم الجوال أرقام بس").optional().or(z.literal("").transform(() => undefined)),
    note: optText(140),
    paymentMethod: z.enum(PAYMENT_METHODS),
    bankAccountId: z.guid().nullable(),
    // وقت الطلب على الجهاز (لو اتعمل بدون نت واترفع بعدين)
    deviceCreatedAt: z.iso.datetime().optional(),
    // ساعة الجهاز وقت الرفع: السيرفر بيقارنها بساعته ويصحّح وقت الطلب
    sentAt: z.iso.datetime().optional(),
    // إمتى المنيو ده نزل من السيرفر، والإجمالي اللي الموظف شافه (للمراجعة بس، السعر من السيرفر)
    menuAt: z.iso.datetime().optional(),
    clientTotal: z.number().min(0).max(9_999_999).optional(),
    parts: paymentPartsSchema.optional(),
    discount: discountSchema.optional(),
    // اتحفظ على الجهاز واترفع بعدين (فالكاش يتقبل من غير وردية بعلامة)، ورقمه المتسلسل على الجهاز (عشان الناقص يبان)
    offline: z.boolean().optional(),
    deviceId: z.guid().optional(),
    deviceSeq: z.number().int().min(1).max(1_000_000_000).optional(),
    items: z
      .array(z.object({
        productId: z.guid(), qty: z.number().int().min(1).max(99), note: optText(80),
        options: z.array(z.guid()).max(50).optional(),
        sugar: z.enum(SUGAR_LEVELS).nullable().optional(), // طلب محفوظ على جهاز من قبل ما السكر يبقى مجموعة
      }))
      .min(1, "السلة فاضية"),
  })
  .refine((o) => o.paymentMethod !== "transfer" || o.bankAccountId !== null, { message: "اختر الحساب اللي تحوّل عليه", path: ["bankAccountId"] });

export const bankAccountSchema = z.object({
  label: z.string().trim().min(1, "اكتب اسم البنك").max(40),
  account: z.string().trim().min(4, "اكتب رقم الحساب أو الآيبان").max(40),
});

// ---------- الحسابات (الأسبوع 5) ----------
export const EXPENSE_CATEGORIES = ["fuel", "gas", "generator", "location", "salaries", "supplies", "maintenance", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

const amount = (msg: string, min = 0) =>
  z.coerce.number({ message: msg }).min(min, msg).max(1_000_000, msg).transform((n) => Math.round(n * 100) / 100);

export const expenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES, { message: "اختر البند" }),
  amount: amount("المبلغ لازم يكون رقم أكبر من صفر", 0.01),
  truckId: z.guid().nullable(),
  spentOn: z.iso.date({ message: "التاريخ غلط" }),
  note: optText(100),
});

export const cashSchema = amount("المبلغ لازم يكون رقم");

/** حركة على درج الوردية: فكّة داخلة، أو مصروف طالع (بيدخل المصاريف لوحده) */
export const cashMovementSchema = z
  .object({
    shiftId: z.guid(),
    kind: z.enum(["in", "expense"]),
    amount: amount("اكتب مبلغ أكبر من صفر", 0.01),
    category: z.enum(EXPENSE_CATEGORIES).nullable(),
    note: optText(200),
  })
  .refine((v) => v.kind !== "expense" || v.category !== null, { message: "اختر نوع المصروف", path: ["category"] });

/** تسليم كاش: المندوب محتاج رمز المستلم. المدير بيسجل إنه هو اللي استلم */
export const handoverSchema = z.object({
  shiftId: z.guid(),
  amount: amount("اكتب مبلغ أكبر من صفر", 0.01),
  receiverId: z.guid().nullable(),
  pin: z.string().max(4),
  note: optText(200),
});

// ---------- البضاعة. id من الجهاز: دوستين = حركة وحدة ----------
const whole = (msg: string, min: number, max: number) => z.coerce.number({ message: msg }).int(msg).min(min, msg).max(max, msg);
/** instead = الصنف اللي ما ينزل من المنتج لما ينختار هذا الاختيار (كوب كبير بدل الصغير) */
export const stockItemSchema = z.object({
  id: z.guid().nullable(),
  name: z.string().trim().min(1, "اكتب اسم الصنف").max(40, "الاسم طويل"),
  packSize: whole("عدد الباكيت رقم صحيح من 1", 1, 10_000),
  lowAt: whole("حد التنبيه رقم صحيح", 0, 100_000),
  packPrice: z.number().nullable(),
  usage: z.array(z.object({ productId: z.guid().nullable(), optionId: z.guid().nullable(), qty: whole("الكمية من 1 إلى 99", 1, 99), instead: z.guid().nullable() })).min(1, "اختر منتج واحد على الأقل").max(500),
});
export const stockBuySchema = z.object({ id: z.guid(), truckId: z.guid(), itemId: z.guid(), packs: whole("اكتب كم باكيت", 1, 10_000), amount: amount("اكتب كم دفعت", 0.01), drawer: z.boolean() });
export const stockWasteSchema = z.object({ id: z.guid(), truckId: z.guid(), itemId: z.guid(), qty: whole("اكتب كم تلف", 1, 100_000), reason: z.string().trim().min(1, "اكتب السبب بكلمتين").max(200) });
export const stockCountSchema = z.object({
  id: z.guid(), truckId: z.guid(),
  lines: z.array(z.object({ itemId: z.guid(), packs: whole("العدد رقم صحيح", 0, 10_000), units: whole("العدد رقم صحيح", 0, 1_000_000) })).min(1).max(10),
});

export const alertRulesSchema = z.object({
  blind_count: z.boolean(),
  shortage_limit: z.coerce.number().min(0).max(10_000),
  expense_limit: z.coerce.number().min(0).max(10_000),
  cancel_pct: z.coerce.number().min(0).max(100),
  cancel_min: z.coerce.number().int().min(1).max(100),
  discount_limit: z.coerce.number().min(0).max(100),
  discount_pct: z.coerce.number().min(0).max(100),
  unpaid_minutes: z.coerce.number().int().min(5).max(1440),
  stock_pct: z.coerce.number().min(0).max(100),
  stock_units: z.coerce.number().int().min(0).max(10_000),
  stock_required: z.boolean(),
  open_hours: z.coerce.number().int().min(1).max(168),
}).partial();

/** طلب اترفض رفعه من الجهاز: بيوصل للمدير بمحتواه زي ما هو */
export const rejectedSchema = z.object({
  id: z.guid(), truckId: z.guid(), label: optText(120), count: z.number().int().min(0).max(9999).optional(),
  clientTotal: z.number().min(0).max(9_999_999).optional(), paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  plate: optText(40), carType: optText(40), carColor: optText(40), phone: optText(40), deviceCreatedAt: optText(40),
  deviceId: z.guid().optional(), deviceSeq: z.number().int().min(1).max(1_000_000_000).optional(),
  items: z.array(z.object({ productId: optText(60), qty: z.number(), options: z.array(z.string().max(60)).max(50).optional() })).max(200).optional(),
  discount: discountSchema.optional().catch(undefined), parts: paymentPartsSchema.optional().catch(undefined),
});

/** تعديل طلب ما اندفع: تقليل سطر موجود، أو سطر جديد */
export const editOrderSchema = z.object({
  changes: z.array(z.union([
    z.object({ itemId: z.guid(), qty: z.number().int().min(0).max(99) }),
    z.object({ id: z.guid(), productId: z.guid(), qty: z.number().int().min(1).max(99), options: z.array(z.guid()).max(50), note: optText(80) }),
  ])).min(1).max(100),
  reason: optText(200),
});

/** الرقم الضريبي في السعودية: 15 رقم يبدأ وينتهي بـ 3 */
export const VAT_RE = /^3\d{13}3$/;
export const settingsSchema = z.object({
  name: z.string().trim().min(2, "اسم العربة حرفين على الأقل").max(80),
  city: citySchema.nullable(),
  vatNumber: z.string().trim().refine((v) => v === "" || VAT_RE.test(v), "الرقم الضريبي 15 رقم يبدأ وينتهي بـ 3").transform((v) => v || null),
});

// ---------- الربط مع هيئة الزكاة ----------
export const SELLER_ID_SCHEMES = ["CRN", "700", "MOM", "SAG"] as const;
const address = (msg: string) => z.string().trim().min(1, msg).max(127, "النص طويل");
export const einvoiceLinkSchema = z.object({
  otp: z.string().regex(/^\d{6}$/, "رمز «فاتورة» 6 أرقام"),
  idScheme: z.enum(SELLER_ID_SCHEMES),
  sellerId: z.string().trim().regex(/^[a-zA-Z0-9]{1,30}$/, "اكتب رقم السجل بدون مسافات"),
  street: address("اكتب اسم الشارع"),
  buildingNo: z.string().regex(/^\d{4}$/, "رقم المبنى 4 أرقام"),
  district: address("اكتب الحي"),
  city: address("اكتب المدينة"),
  postalCode: z.string().regex(/^\d{5}$/, "الرمز البريدي 5 أرقام"),
});
