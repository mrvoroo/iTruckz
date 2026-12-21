// قواعد الاشتراك (نفس app.tenant_active في الداتابيز). الداتابيز هي اللي بتمنع، وده للعرض بس.

export const GRACE_DAYS = 2; // أيام سماح بعد انتهاء الاشتراك قبل ما البيع يقف
export const WARN_DAYS = 5; // ننبّه المالك قبل الانتهاء بكام يوم
const DAY = 86_400_000;

export type SubTenant = { status: string; trialEndsAt: string; paidUntil: string | null };

/** العميل يقدر يبيع؟ */
export function canSell(t: SubTenant, now = Date.now()): boolean {
  if (t.status === "trial") return new Date(t.trialEndsAt).getTime() > now;
  if (t.status === "active") return !t.paidUntil || new Date(t.paidUntil).getTime() + GRACE_DAYS * DAY > now;
  return false;
}

/**
 * تنبيه التجديد للمالك:
 * soon = فاضل أيام قليلة · grace = خلص وفي السماح (البيع لسه شغال) · null = مفيش تنبيه
 */
export function renewal(t: SubTenant, now = Date.now()): { kind: "soon" | "grace"; days: number } | null {
  if (t.status !== "active" || !t.paidUntil) return null;
  const end = new Date(t.paidUntil).getTime();
  if (end > now) {
    const days = Math.ceil((end - now) / DAY);
    return days <= WARN_DAYS ? { kind: "soon", days } : null;
  }
  const left = Math.ceil((end + GRACE_DAYS * DAY - now) / DAY);
  return left > 0 ? { kind: "grace", days: left } : null;
}

/** وقت الطلب على السيرفر (عشان الواجهة تحسب الأيام الباقية من نفس اللحظة) */
export const requestTime = () => Date.now();
