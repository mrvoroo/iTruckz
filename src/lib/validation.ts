import { z } from "zod";
import { SLUG_RE } from "./slug.ts";
import { PIN_RE } from "./pin.ts";

export const BUSINESS_TYPES = ["coffee", "tea_karak", "juice", "burger", "desserts", "other"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const emailSchema = z.string().trim().toLowerCase().email("اكتب إيميل صحيح");

export const otpSchema = z.object({
  email: emailSchema,
  token: z.string().trim().regex(/^\d{6}$/, "الكود 6 أرقام"),
});

/** المدن (لقرارات التوسع). «أخرى» للباقي */
export const SAUDI_CITIES = ["الرياض", "جدة", "مكة", "المدينة", "الدمام", "الخبر", "الظهران", "الأحساء", "القطيف", "الجبيل", "الطائف",
  "تبوك", "بريدة", "عنيزة", "حائل", "أبها", "خميس مشيط", "جازان", "نجران", "ينبع", "الباحة", "عرعر", "سكاكا", "أخرى"] as const;
const citySchema = z.enum(SAUDI_CITIES, { message: "اختار المدينة" });

export const signupSchema = z.object({
  businessType: z.enum(BUSINESS_TYPES, { message: "اختار نوع النشاط" }),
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
    role: z.enum(STAFF_ROLES, { message: "اختار الدور" }),
    truckId: z.guid().nullable(),
    pin: pinSchema,
  })
  .refine((v) => v.role === "admin" || v.truckId !== null, { message: "اختار العربة", path: ["truckId"] });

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
  hasSugar: z.boolean(),
  active: z.boolean(),
});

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
    // اتحفظ على الجهاز واترفع بعدين (فالكاش يتقبل من غير وردية بعلامة)، ورقمه المتسلسل على الجهاز (عشان الناقص يبان)
    offline: z.boolean().optional(),
    deviceId: z.guid().optional(),
    deviceSeq: z.number().int().min(1).max(1_000_000_000).optional(),
    items: z
      .array(z.object({ productId: z.guid(), qty: z.number().int().min(1).max(99), sugar: z.enum(SUGAR_LEVELS).nullable(), note: optText(80) }))
      .min(1, "السلة فاضية"),
  })
  .refine((o) => o.paymentMethod !== "transfer" || o.bankAccountId !== null, { message: "اختار الحساب اللي اتحوّل عليه", path: ["bankAccountId"] });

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
  category: z.enum(EXPENSE_CATEGORIES, { message: "اختار البند" }),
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

export const alertRulesSchema = z.object({
  blind_count: z.boolean(),
  shortage_limit: z.coerce.number().min(0).max(10_000),
  expense_limit: z.coerce.number().min(0).max(10_000),
  cancel_pct: z.coerce.number().min(0).max(100),
  cancel_min: z.coerce.number().int().min(1).max(100),
  unpaid_minutes: z.coerce.number().int().min(5).max(1440),
  open_hours: z.coerce.number().int().min(1).max(168),
}).partial();

/** طلب اترفض رفعه من الجهاز: بيوصل للمدير بمحتواه زي ما هو */
export const rejectedSchema = z.object({
  id: z.guid(), truckId: z.guid(), label: optText(120), count: z.number().int().min(0).max(9999).optional(),
  clientTotal: z.number().min(0).max(9_999_999).optional(), paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  plate: optText(40), carType: optText(40), carColor: optText(40), phone: optText(40), deviceCreatedAt: optText(40),
  deviceId: z.guid().optional(), deviceSeq: z.number().int().min(1).max(1_000_000_000).optional(),
  items: z.array(z.object({ productId: optText(60), qty: z.number() })).max(200).optional(),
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
