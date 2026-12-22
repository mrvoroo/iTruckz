// حساب للعرض بس، بالهللات الصحيحة (من غير كسور عشرية). اللي بيتسجل هو حساب السيرفر دايماً.

/** «9.99» أو 9.99 ← 999. أي حاجة مش رقم موجب ← 0 */
export function toHalalas(v: number | string): number {
  const m = /^(\d{1,9})(?:\.(\d*))?$/.exec(String(v).trim());
  return m ? parseInt(m[1], 10) * 100 + parseInt(`${m[2] ?? ""}00`.slice(0, 2), 10) : 0;
}

/** للعرض: 1250 ← «12.50»، و1200 ← «12» */
export function sar(h: number): string {
  return h % 100 === 0 ? String(h / 100) : exact(h);
}

/** للإرسال للسيرفر: هللتين دايماً */
export function exact(h: number): string {
  const a = Math.abs(h);
  return `${h < 0 ? "-" : ""}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}

export type DiscountKind = "percent" | "amount";

/** نفس تقريب app.check_discount في الداتابيز: نص هللة لفوق */
export function discountOf(subtotal: number, kind: DiscountKind, value: string): number {
  const v = toHalalas(value);
  return kind === "amount" ? v : Math.floor((subtotal * v + 5000) / 10_000);
}

/** جوه حد المندوب؟ (السيرفر هو اللي بيقرر، ده عشان الشاشة تطلب الرمز من بدري) */
export function withinLimit(subtotal: number, discount: number, limitPercent: number): boolean {
  return discount < subtotal && discount <= discountOf(subtotal, "percent", String(limitPercent));
}

/** ورق ممكن العميل يدفع بيه: أقرب 3 فوق المبلغ */
export function notesFor(total: number): number[] {
  const round = [1000, 5000, 10_000].map((n) => Math.ceil(total / n) * n);
  return [...new Set([...round, 20_000, 50_000])].filter((n) => n > total).sort((a, b) => a - b).slice(0, 3);
}
