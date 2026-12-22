// فترات التقارير وروابطها وكلامها. من غير أي حساب فلوس: كل رقم جاي جاهز من SQL.
export const PERIODS = [
  { key: "today", label: "اليوم" },
  { key: "yesterday", label: "أمس" },
  { key: "7d", label: "آخر 7 أيام" },
  { key: "month", label: "هذا الشهر" },
  { key: "last", label: "الشهر اللي فات" },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"] | "custom";
export type Range = { key: PeriodKey; from: string; to: string };

const DAY_RE = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const MAX_DAYS = 370; // نفس حد app.report_guard

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const realDay = (v: unknown): v is string => typeof v === "string" && DAY_RE.test(v) && addDays(v, 0) === v;

/** الفترة من الرابط. أي حاجة غلط ← اليوم */
export function parseRange(sp: { p?: unknown; from?: unknown; to?: unknown }, today: string): Range {
  if (sp.p === "custom" && realDay(sp.from) && realDay(sp.to)) {
    let [from, to] = sp.from <= sp.to ? [sp.from, sp.to] : [sp.to, sp.from];
    if (to > today) to = today;
    if (from > to) from = to;
    if (daysBetween(from, to) > MAX_DAYS) from = addDays(to, -MAX_DAYS);
    return { key: "custom", from, to };
  }
  const month = `${today.slice(0, 8)}01`, lastEnd = addDays(month, -1), yesterday = addDays(today, -1);
  switch (sp.p) {
    case "yesterday": return { key: "yesterday", from: yesterday, to: yesterday };
    case "7d": return { key: "7d", from: addDays(today, -6), to: today };
    case "month": return { key: "month", from: month, to: today };
    case "last": return { key: "last", from: `${lastEnd.slice(0, 8)}01`, to: lastEnd };
    default: return { key: "today", from: today, to: today };
  }
}

/** آخر 5 أرباع سنة (الإقرار ربع سنوي)، الأحدث الأول */
export function quarters(today: string): { key: string; label: string; from: string; to: string }[] {
  let y = +today.slice(0, 4), q = Math.ceil(+today.slice(5, 7) / 3);
  return Array.from({ length: 5 }, () => {
    const from = `${y}-${String(q * 3 - 2).padStart(2, "0")}-01`;
    const to = addDays(q === 4 ? `${y + 1}-01-01` : `${y}-${String(q * 3 + 1).padStart(2, "0")}-01`, -1);
    const row = { key: `${y}-${q}`, label: `الربع ${["الأول", "الثاني", "الثالث", "الرابع"][q - 1]} ${y}`, from, to: to > today ? today : to };
    if (q === 1) { q = 4; y--; } else q--;
    return row;
  });
}

export type Query = Record<string, string | number | null | undefined>;
/** الفترة والعربة في الرابط، ومعاهم أي فلتر */
export function reportQuery(r: Range, truck: string | null, more: Query = {}): string {
  const q = new URLSearchParams({ p: r.key });
  if (r.key === "custom") { q.set("from", r.from); q.set("to", r.to); }
  if (truck) q.set("truck", truck);
  for (const [k, v] of Object.entries(more)) if (v !== null && v !== undefined && v !== "") q.set(k, String(v));
  return q.toString();
}

/** عدد ومعدوده: طلب واحد، طلبين، 3 طلبات، 11 طلب */
export function plural(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  return `${String(n).replace(/\B(?=(\d{3})+$)/g, ",")} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
}
export const nOrders = (n: number) => plural(n, "طلب واحد", "طلبين", "طلبات", "طلب");
export const nDays = (n: number) => plural(n, "يوم واحد", "يومين", "أيام", "يوم");
export const nCustomers = (n: number) => plural(n, "عميل واحد", "عميلين", "عملاء", "عميل");

export const DOW = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const dowOf = (day: string) => DOW[new Date(`${day}T00:00:00Z`).getUTCDay()];
export const shortDay = (d: string) => `${+d.slice(8)}/${+d.slice(5, 7)}`;
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const longDay = (d: string) => `${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}`;
export const monthName = (d: string) => MONTHS[+d.slice(5, 7) - 1];
export const rangeLabel = (r: { from: string; to: string }) => (r.from === r.to ? `${dowOf(r.from)} ${longDay(r.from)}` : `${longDay(r.from)} – ${longDay(r.to)} ${r.to.slice(0, 4)}`);

/** 20 ← «8م». للمحاور والخانات */
export const hourShort = (h: number) => `${h % 12 || 12}${h < 12 ? "ص" : "م"}`;
/** «8 – 11 بالليل»: بداية ونهاية، ووقت اليوم من البداية */
export function hourSpan(h: number, hours = 3): string {
  const part = h < 4 || h >= 19 ? "بالليل" : h < 12 ? "الصبح" : h < 16 ? "الظهر" : "العصر";
  return `${h % 12 || 12}\u00a0–\u00a0${(h + hours) % 12 || 12} ${part}`;
}

/** عنوان المقارنة: «الثلاثاء اللي فات لنفس الساعة» */
export function versus(from: string, to: string, partial: boolean): string {
  if (from === to) return `${dowOf(from)} اللي فات${partial ? " لنفس الساعة" : ""}`;
  return `الـ ${daysBetween(from, to) + 1} يوم اللي قبلها${partial ? " لنفس الساعة" : ""}`;
}

/** الأرقام اللي الطلبات بتتفتح منها (نفس metric في report_orders) */
export const METRIC_TITLE: Record<string, string> = {
  revenue: "المبيعات", refunds: "فلوس رجعت للعملاء", corrections: "طرق دفع تغيّرت", vat: "الضريبة", cost: "تكلفة البضاعة", waste: "الهدر", discounts: "الخصومات",
  orders: "كل الطلبات", cancelled: "طلبات ملغية", unpaid: "طلبات ما اندفعت", product: "مبيعات صنف", slow: "أبطأ الطلبات", no_invoice: "طلبات من غير فاتورة",
};
/** calendar=1: ضريبة الإقرار بتاريخ التقويم، مش بيوم العربة */
export const FILTER_KEYS = ["metric", "method", "bank", "staff", "hour", "dow", "product", "customer", "seg", "calendar"] as const;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** الأرقام اللي بتاريخ التقويم (بتتفتح من شاشة الضريبة) */
export const isCalendar = (f: Record<string, string>) => f.metric === "no_invoice" || (f.metric === "vat" && f.calendar === "1");
/** فلتر الطلبات من الرابط، بعد ما كل قيمة تتراجع (الداتابيز بتراجع تاني) */
export function parseFilter(sp: Record<string, unknown>): Record<string, string> {
  const ok: Record<(typeof FILTER_KEYS)[number], (v: string) => boolean> = {
    metric: (v) => v in METRIC_TITLE, method: (v) => ["cash", "card", "transfer"].includes(v), bank: (v) => v === "none" || UUID.test(v), staff: (v) => UUID.test(v),
    hour: (v) => /^(1?\d|2[0-3])$/.test(v), dow: (v) => /^[0-6]$/.test(v), product: (v) => UUID.test(v), customer: (v) => UUID.test(v), seg: (v) => ["new", "returning", "unknown"].includes(v),
    calendar: (v) => v === "1",
  };
  const out: Record<string, string> = {};
  for (const k of FILTER_KEYS) { const v = sp[k]; if (typeof v === "string" && ok[k](v)) out[k] = v; }
  return out;
}

/** 0501234567 ← 966501234567 لرابط واتساب */
export function waNumber(phone: string | null): string | null {
  const d = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (/^05\d{8}$/.test(d)) return `966${d.slice(1)}`;
  return /^9665\d{8}$/.test(d) ? d : null;
}
