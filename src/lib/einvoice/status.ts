import type { Environment } from "./types.ts";

export type EInvoiceStatus =
  | { linked: false }
  | { linked: true; environment: Environment; paused: boolean; delivered: number; waiting: number; overdue: number; problem: number; uninvoiced: number };

export type EInvoiceMessage = { tone: "good" | "wait" | "warn" | "bad" | "off"; title: string; detail: string; sandbox?: boolean };

const count = (n: number) => (n === 1 ? "فاتورة وحدة" : n === 2 ? "فاتورتين" : n <= 10 ? `${n} فواتير` : `${n} فاتورة`);
const sales = (n: number) => (n === 1 ? "طلب واحد مدفوع" : n === 2 ? "طلبين مدفوعين" : n <= 10 ? `${n} طلبات مدفوعة` : `${n} طلب مدفوع`);

/** جملة واحدة للمالك. الأخطر أول، و«كله وصل» ما تنقال إلا لو كل بيع له فاتورة وصلت */
export function einvoiceMessage(s: EInvoiceStatus | null): EInvoiceMessage {
  if (!s) return { tone: "warn", title: "ما قدرنا نجيب حالة الفواتير", detail: "حدّث الصفحة بعد شوي." };
  if (!s.linked) return { tone: "off", title: "الربط مع الهيئة ما تفعّل", detail: "فواتيرك تطلع برمزها، لكن ما ترسل للهيئة لين يتفعّل الربط." };
  const sandbox = s.environment !== "production";
  if (s.problem) return { sandbox, tone: "bad", title: `${count(s.problem)} تحتاج مراجعة`, detail: "الهيئة ما قبلتها أو بياناتها ناقصة. تواصل مع الدعم ونحلها معك." };
  if (s.overdue) return { sandbox, tone: "bad", title: `${count(s.overdue)} تأخرت على الهيئة`, detail: s.paused ? "الإرسال موقوف. تواصل مع الدعم عشان نشغّله." : "عدّى عليها أكثر من 24 ساعة، ونحاول نرسلها. تواصل مع الدعم." };
  if (s.uninvoiced) return { sandbox, tone: "warn", title: `${sales(s.uninvoiced)} بدون فاتورة`, detail: "افتح الطلبات وطلّع فواتيرها عشان ترسل للهيئة." };
  if (s.paused) return { sandbox, tone: "warn", title: "الإرسال للهيئة موقوف", detail: s.waiting ? `${count(s.waiting)} تنتظر. تواصل مع الدعم عشان نشغّله.` : "تواصل مع الدعم عشان نشغّله." };
  if (s.waiting) return { sandbox, tone: "wait", title: `${count(s.waiting)} تنتظر الإرسال`, detail: "ترسل لحالها، ما عليك شي." };
  if (!s.delivered) return { sandbox, tone: "good", title: "الربط شغال", detail: "أول فاتورة تطلعها ترسل للهيئة لحالها." };
  return { sandbox, tone: "good", title: "كل فواتيرك وصلت", detail: `${count(s.delivered)} وصلت هيئة الزكاة والضريبة.` };
}
