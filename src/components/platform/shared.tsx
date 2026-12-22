import Link from "next/link";
import { cn } from "@/lib/utils";
import { money } from "@/components/orders/labels";

// ---------- الأنواع (نفس اللي راجع من دوال المنصة في الداتابيز) ----------
export type Plan = "basic" | "pro" | "fleet";
export type TenantRow = {
  id: string; name: string; slug: string; city: string | null; business_type: string; plan: Plan; status: string; extra_trucks: number;
  trial_ends_at: string; paid_until: string | null; created_at: string; active: boolean; price: number;
  trucks: number; staff: number; customers: number; orders: number; sales: number; cost: number; cancelled: number;
  prep_min: number | null; offline: number; days_active: number; expenses: number; shift_gap: number;
  last_order_at: string | null; paid_total: number; owner: { name: string; email: string } | null;
};
export type Payment = { tenant: string; tenant_id: string; plan: Plan; amount: number; method: string; reference: string | null; from: string; until: string; at: string };
export type Stats = {
  days: number; tenants: number; paying: number; trial: number; trial_expired: number; expired: number; suspended: number; signups: number;
  conversion: number | null; mrr: number; income_period: number; income_total: number; gmv: number; orders: number; active_tenants: number;
  customers: number; trucks: number;
  series: { day: string; signups: number; orders: number; gmv: number; active: number }[];
  income_months: { month: string; income: number }[];
  plan_mix: Record<string, number>; city_mix: { city: string; tenants: number; paying: number }[];
  business_mix: Record<string, number>; payments: Payment[];
};

export const PLAN: Record<Plan, string> = { basic: "أساسي", pro: "احترافي", fleet: "أسطول" };
export const PLAN_PRICE = (p: Plan, extra = 0) => (p === "basic" ? 99 : p === "pro" ? 199 : 449 + 129 * extra);
export const BUSINESS: Record<string, string> = { coffee: "قهوة", tea_karak: "شاي وكرك", juice: "عصيرات", burger: "برجر", desserts: "حلويات", ice_cream: "آيس كريم", other: "غيره" };
export const METHOD: Record<string, string> = { transfer: "تحويل", stc_pay: "STC Pay", cash: "كاش", other: "غيره", card: "شبكة", later: "آجل" };
export const N = (v: unknown) => Number(v ?? 0);
const DAY = 86_400_000;

export const fmtDay = (iso: string) =>
  new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { timeZone: "Asia/Riyadh", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
export const sar = (v: number) => `${money(Math.round(v * 100) / 100)} ريال`;
export const pct = (v: number | null) => (v === null || !Number.isFinite(v) ? "—" : `${Math.round(v * 10) / 10}%`);

export type SubKey = "trial" | "active" | "soon" | "stopped";
/** حالة الاشتراك بكلمة + الأيام الباقية (سالب = عدّى) */
export function subState(t: Pick<TenantRow, "status" | "trial_ends_at" | "paid_until" | "active" | "plan">, now: number): { key: SubKey; label: string; tone: string; days: number | null } {
  if (t.status === "suspended") return { key: "stopped", label: "موقوف", tone: "bg-bad-bg text-bad", days: null };
  if (t.status === "trial") {
    const d = Math.ceil((Date.parse(t.trial_ends_at) - now) / DAY);
    return d > 0 ? { key: d <= 3 ? "soon" : "trial", label: `تجربة · باقي ${d} يوم`, tone: d <= 3 ? "bg-warn-bg text-warn" : "bg-sky-100 text-sky-800", days: d }
                 : { key: "stopped", label: "التجربة خلصت", tone: "bg-bad-bg text-bad", days: d };
  }
  if (!t.paid_until) return { key: "active", label: PLAN[t.plan], tone: "bg-good-bg text-good", days: null };
  const d = Math.ceil((Date.parse(t.paid_until) - now) / DAY);
  if (!t.active) return { key: "stopped", label: "الاشتراك خلص", tone: "bg-bad-bg text-bad", days: d };
  if (d <= 0) return { key: "soon", label: "في أيام السماح", tone: "bg-warn-bg text-warn", days: d };
  return { key: d <= 5 ? "soon" : "active", label: `${PLAN[t.plan]} · باقي ${d} يوم`, tone: d <= 5 ? "bg-warn-bg text-warn" : "bg-good-bg text-good", days: d };
}

// ---------- مكونات العرض ----------
export function Stat({ label, value, hint, tone, wide }: { label: string; value: string; hint?: string; tone?: "good" | "bad" | "warn"; wide?: boolean }) {
  return (
    <div className={cn("grid content-start gap-1 rounded-[var(--radius-card)] bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-line/70", wide && "col-span-2 lg:col-span-1")}>
      <p className="text-sm leading-snug text-ink-2">{label}</p>
      <p className={cn("font-display text-2xl font-bold leading-tight sm:text-3xl", tone === "bad" && "text-bad", tone === "good" && "text-good", tone === "warn" && "text-warn")}>{value}</p>
      {hint ? <p className="text-xs leading-snug text-ink-3">{hint}</p> : null}
    </div>
  );
}

export function Panel({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("grid min-w-0 grid-cols-1 content-start gap-3 rounded-[var(--radius-card)] bg-card p-5 shadow-[var(--shadow-card)] ring-1 ring-line/70", className)}>
      <div className="flex items-center gap-2"><h2 className="flex-1 font-display text-lg font-bold">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

/** قايمة مرتبة بعمود رفيع بلون واحد، والرقم مكتوب جنبه */
export function Ranked({ rows, format = (v) => money(Math.round(v * 100) / 100), empty = "ما فيه بيانات للحين" }: {
  rows: { name: string; value: number; sub?: string; href?: string }[]; format?: (v: number) => string; empty?: string;
}) {
  if (!rows.length) return <p className="text-sm text-ink-3">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="grid gap-3">
      {rows.map((r, i) => (
        <li key={`${r.name}-${i}`} className="grid gap-1">
          <div className="flex items-baseline gap-2">
            {r.href ? <Link href={r.href} className="relative min-w-0 flex-1 truncate py-0.5 font-semibold text-sky-800 after:absolute after:-inset-3 after:content-[''] hover:underline">{r.name}</Link>
                    : <span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span>}
            <span className="shrink-0 font-display font-bold">{format(r.value)}</span>
          </div>
          <div aria-hidden className="h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-sky-600" style={{ width: r.value ? `${Math.max(2, (r.value / max) * 100)}%` : 0 }} /></div>
          {r.sub ? <span className="text-xs text-ink-3">{r.sub}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function Pill({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full whitespace-nowrap px-3 py-1 text-xs font-bold", tone)}>{children}</span>;
}
