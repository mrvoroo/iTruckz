import { createHmac, randomBytes, createHash } from "node:crypto";

// الـ PIN ما يكون كلمة المرور. كلمة المرور الحقيقية تنحسب في السيرفر بس من سر ما يطلع للمتصفح،
// فما ينفع أحد يجرّب الأرقام مباشرة على Supabase.

export const PIN_RE = /^\d{4}$/;

export function isValidPin(pin: string): boolean {
  return PIN_RE.test(pin);
}

/** كلمة مرور الموظف في Supabase = HMAC(STAFF_PIN_PEPPER, user_id:pin) */
export function staffPassword(pepper: string, userId: string, pin: string): string {
  if (pepper.length < 32) throw new Error("STAFF_PIN_PEPPER لازم يكون 32 حرف على الأقل");
  if (!isValidPin(pin)) throw new Error("invalid_pin");
  return createHmac("sha256", pepper).update(`${userId}:${pin}`).digest("hex");
}

/** إيميل داخلي للموظف (ما يستقبل رسائل). الموظف ما يعرفه ولا يحتاجه. */
export function staffEmail(id: string): string {
  return `staff.${id}@staff.itruckz.invalid`;
}

/** مفتاح الجهاز: يتحفظ في كوكي httpOnly، والداتابيز فيها الـ hash بس */
export function newDeviceToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashDeviceToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export const DEVICE_COOKIE = "itz_device";
