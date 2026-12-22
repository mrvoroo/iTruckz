import { DOW, hourSpan } from "@/lib/reports";
import type { Brief } from "./types";
import { round, sar } from "./parts";

/** جملة واحدة مفيدة من آخر 4 أسابيع */
export function insightText(b: Brief["insight"]): string | null {
  if (!b) return null;
  const share = b.pct >= 45 && b.pct <= 55 ? "نص مبيعاتك" : `${b.pct}% من مبيعاتك`;
  return b.dow === null ? `${share} تجي بين ${hourSpan(b.hour)}` : `${DOW[b.dow]} ${hourSpan(b.hour)} لحاله ${share}`;
}
export function tomorrowText(t: Brief["tomorrow"]): string | null {
  if (!t) return null;
  return [`بكرة ${DOW[t.dow]}، تبيع فيه عادةً حوالي ${round(t.avg)} ر.س`, t.product && t.qty ? `جهّز على الأقل ${sar(t.qty)} حبة ${t.product}` : null, t.hour !== null ? `والزحمة ${hourSpan(t.hour)}` : null].filter(Boolean).join("، ");
}
