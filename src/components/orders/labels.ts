import type { PaymentMethod, Sugar } from "@/lib/validation";

// أشهر السيارات في السعودية (اختيار سريع، والمندوب يقدر يسيبها فاضية)
export const CAR_TYPES = ["كامري", "هايلكس", "لاندكروزر", "يوكن", "تاهو", "باترول", "أكسنت", "إلنترا", "سوناتا", "كورولا", "أكورد", "تويوتا راف"];

export const CAR_COLORS: { name: string; hex: string; dark?: boolean }[] = [
  { name: "أبيض", hex: "#ffffff" },
  { name: "أسود", hex: "#111827", dark: true },
  { name: "فضي", hex: "#c7ccd1" },
  { name: "رمادي", hex: "#6b7280", dark: true },
  { name: "أحمر", hex: "#c62828", dark: true },
  { name: "أزرق", hex: "#1e4fd8", dark: true },
  { name: "كحلي", hex: "#1f2a44", dark: true },
  { name: "بني", hex: "#6d4c41", dark: true },
  { name: "بيج", hex: "#d8c3a5" },
  { name: "ذهبي", hex: "#c9a227" },
  { name: "أخضر", hex: "#2e7d32", dark: true },
];

export const SUGAR_LABEL: Record<Sugar, string> = { normal: "عادي", extra: "زيادة", stevia: "ستيفيا", none: "بدون" };
export const ROLE_LABEL: Record<string, string> = { owner: "المالك", admin: "أدمن", runner: "مندوب", kitchen: "مطبخ" };
export const PAYMENT_LABEL: Record<PaymentMethod, string> = { later: "بعدين", cash: "كاش", card: "شبكة", transfer: "تحويل" };
export const STATUS_LABEL: Record<string, string> = { new: "جديد", preparing: "يتجهز", ready: "جاهز", delivered: "تم التسليم", cancelled: "ملغي" };

export function money(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** وقت بتوقيت الرياض: «6 ديسمبر · 4:30 م» */
export function riyadhTime(iso: string, withDay = true): string {
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", {
    timeZone: "Asia/Riyadh", hour: "numeric", minute: "2-digit", ...(withDay ? { day: "numeric", month: "long" } : {}),
  }).format(new Date(iso));
}

export const EXPENSE_LABEL: Record<string, string> = {
  fuel: "بنزين", gas: "غاز", generator: "مولد", location: "إيجار الموقع", salaries: "رواتب", supplies: "مستلزمات", maintenance: "صيانة", other: "غيره",
};
