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

export const signupSchema = z.object({
  businessType: z.enum(BUSINESS_TYPES, { message: "اختار نوع النشاط" }),
  name: z.string().trim().min(2, "اسم العربة حرفين على الأقل").max(80),
  slug: z.string().trim().toLowerCase().regex(SLUG_RE, "الرابط حروف إنجليزية وأرقام وشرطة، من 3 لـ 32 حرف"),
  displayName: z.string().trim().min(1, "اكتب اسمك").max(60),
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
