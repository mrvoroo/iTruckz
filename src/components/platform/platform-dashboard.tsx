"use client";

import { useMemo, useState, useTransition } from "react";
import { ExternalLink, LoaderCircle, Pause, Play, Search, TimerReset, Zap, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { activateSubscription, extendTrial, setTenantSuspended } from "@/app/platform/actions";
import { normalizeNumber } from "@/lib/validation";
import { money } from "@/components/orders/labels";

type Plan = "basic" | "pro" | "fleet";
export type Tenant = {
  id: string; name: string; slug: string; business_type: string; plan: Plan; status: string; extra_trucks: number;
  trial_ends_at: string; paid_until: string | null; created_at: string; active: boolean; price: number;
  trucks: number; orders_7d: number; last_order_at: string | null; owner: { name: string; email: string } | null;
};
export type Overview = {
  tenants: Tenant[]; income_month: number; income_total: number; mrr: number;
  payments: { tenant: string; plan: Plan; amount: number; method: string; reference: string | null; until: string; at: string }[];
};

const PLAN: Record<Plan, string> = { basic: "أساسي", pro: "احترافي", fleet: "أسطول" };
const PRICE = (p: Plan, extra: number) => (p === "basic" ? 99 : p === "pro" ? 199 : 449 + 129 * extra);
const METHOD: Record<string, string> = { transfer: "تحويل", stc_pay: "STC Pay", cash: "كاش", other: "غيره" };
const DAY = 86_400_000;
const day = (iso: string) => new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { timeZone: "Asia/Riyadh", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

type Filter = "all" | "trial" | "active" | "soon" | "stopped";
const FILTERS: [Filter, string][] = [["all", "الكل"], ["trial", "تجربة"], ["active", "مشترك"], ["soon", "قرب ينتهي"], ["stopped", "واقف"]];

/** الحالة بكلمة وحدة + كام يوم فاضل */
function state(t: Tenant, now: number): { key: Exclude<Filter, "all">; label: string; tone: string; days: number | null } {
  if (t.status === "suspended") return { key: "stopped", label: "موقوف", tone: "bg-bad-bg text-bad", days: null };
  if (t.status === "trial") {
    const d = Math.ceil((Date.parse(t.trial_ends_at) - now) / DAY);
    return d > 0 ? { key: d <= 3 ? "soon" : "trial", label: `تجربة · ${d} يوم`, tone: "bg-sky-100 text-sky-800", days: d }
                 : { key: "stopped", label: "التجربة خلصت", tone: "bg-bad-bg text-bad", days: 0 };
  }
  if (!t.paid_until) return { key: "active", label: PLAN[t.plan], tone: "bg-good-bg text-good", days: null };
  const d = Math.ceil((Date.parse(t.paid_until) - now) / DAY);
  if (!t.active) return { key: "stopped", label: "الاشتراك خلص", tone: "bg-bad-bg text-bad", days: d };
  if (d <= 0) return { key: "soon", label: "في السماح", tone: "bg-amber-100 text-amber-900", days: d };
  return { key: d <= 5 ? "soon" : "active", label: `${PLAN[t.plan]} · ${d} يوم`, tone: d <= 5 ? "bg-amber-100 text-amber-900" : "bg-good-bg text-good", days: d };
}

export function PlatformDashboard({ data, tenantUrl, now }: { data: Overview; tenantUrl: string; now: number }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const rows = useMemo(() => data.tenants.map((t) => ({ t, s: state(t, now) })), [data.tenants, now]);
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: rows.length, trial: 0, active: 0, soon: 0, stopped: 0 };
    rows.forEach((r) => { c[r.s.key]++; });
    return c;
  }, [rows]);
  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) => (filter === "all" || r.s.key === filter)
    && (!needle || r.t.name.toLowerCase().includes(needle) || r.t.slug.includes(needle) || (r.t.owner?.email ?? "").toLowerCase().includes(needle)));

  return (
    <div className="grid gap-5">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="مشتركين" value={String(rows.filter((r) => r.t.status === "active" && r.t.active).length)} />
        <Stat label="في التجربة" value={String(rows.filter((r) => r.t.status === "trial" && r.s.key !== "stopped").length)} />
        <Stat label="دخل الشهر ده" value={`${money(Number(data.income_month))} ر.س`} />
        <Stat label="الدخل الشهري المتوقع" value={`${money(Number(data.mrr))} ر.س`} />
      </section>

      <div className="grid gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر بالاسم أو الرابط أو الإيميل" className="ps-11" aria-label="بحث" />
        </div>
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]" role="tablist">
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
              className={cn("h-10 shrink-0 rounded-full border-2 px-4 text-sm font-semibold", filter === k ? "border-sky-600 bg-sky-50 text-sky-800" : "border-line bg-card text-ink-2")}>
              {label} <span className="num text-ink-3">{counts[k]}</span>
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? <p className="rounded-2xl bg-sky-50 p-6 text-center text-ink-2">مفيش عملاء هنا.</p> : null}
      <ul className="grid gap-3 lg:grid-cols-2">
        {shown.map(({ t, s }) => <TenantCard key={t.id} t={t} s={s} url={tenantUrl.replace("{slug}", t.slug)} />)}
      </ul>

      {data.payments.length ? (
        <section className="grid gap-2">
          <h2 className="px-1 font-display text-lg font-bold">آخر المدفوعات <span className="num text-sm font-normal text-ink-3">· الإجمالي {money(Number(data.income_total))} ر.س</span></h2>
          <ul className="grid gap-2">
            {data.payments.map((p, i) => (
              <li key={i} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.tenant} · {PLAN[p.plan]}</p>
                  <p className="text-xs text-ink-3">{METHOD[p.method] ?? p.method}{p.reference ? ` · ${p.reference}` : ""} · {day(p.at)} · لحد {day(p.until)}</p>
                </div>
                <span className="num shrink-0 font-display text-lg font-bold">{money(Number(p.amount))}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)]">
      <p className="text-xs text-ink-3">{label}</p>
      <p className="num font-display text-2xl font-bold">{value}</p>
    </div>
  );
}

function TenantCard({ t, s, url }: { t: Tenant; s: ReturnType<typeof state>; url: string }) {
  const [panel, setPanel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => { setError(null); const r = await fn(); if (r.error) setError(r.error); });

  return (
    <li className="grid gap-3 rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)]">
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-bold">{t.name}</p>
          <a href={url} target="_blank" rel="noopener noreferrer" dir="ltr" className="inline-flex items-center gap-1 text-sm font-semibold text-sky-700">
            {t.slug} <ExternalLink className="size-3.5" />
          </a>
        </div>
        <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-bold", s.tone)}>{s.label}</span>
      </header>
      <dl className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-xl bg-muted p-2"><dd className="num font-display text-base font-bold">{t.trucks}</dd><dt className="text-ink-3">عربات</dt></div>
        <div className="rounded-xl bg-muted p-2"><dd className="num font-display text-base font-bold">{t.orders_7d}</dd><dt className="text-ink-3">طلب / 7 أيام</dt></div>
        <div className="rounded-xl bg-muted p-2"><dd className="num font-display text-base font-bold">{money(Number(t.price))}</dd><dt className="text-ink-3">ر.س / شهر</dt></div>
      </dl>
      <p className="truncate text-xs text-ink-3">
        {t.owner ? <>{t.owner.name} · <span dir="ltr">{t.owner.email}</span></> : "—"} · سجّل {day(t.created_at)}
        {t.last_order_at ? <> · آخر طلب {day(t.last_order_at)}</> : null}
      </p>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" className="h-10" onClick={() => setPanel((v) => !v)}><Zap className="size-4" /> {t.status === "active" ? "جدّد" : "فعّل"}</Button>
        {t.status === "trial" ? (
          <Button size="sm" variant="outline" className="h-10" disabled={pending} onClick={() => run(() => extendTrial(t.id, 7))}><TimerReset className="size-4" /> مدّ التجربة 7 أيام</Button>
        ) : null}
        {t.status === "suspended" ? (
          <Button size="sm" variant="outline" className="h-10" disabled={pending} onClick={() => run(() => setTenantSuspended(t.id, false))}><Play className="size-4" /> رجّعه</Button>
        ) : (
          <Button size="sm" variant="ghost" className="h-10 text-bad" disabled={pending}
            onClick={() => { if (window.confirm(`توقف «${t.name}»؟ البيع هيقف عندهم.`)) run(() => setTenantSuspended(t.id, true)); }}>
            <Pause className="size-4" /> وقّف
          </Button>
        )}
        {pending ? <LoaderCircle className="size-5 animate-spin self-center text-ink-3" /> : null}
      </div>
      {panel ? <ActivateForm t={t} onDone={() => setPanel(false)} /> : null}
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
    </li>
  );
}

function ActivateForm({ t, onDone }: { t: Tenant; onDone: () => void }) {
  const [plan, setPlan] = useState<Plan>(t.status === "trial" ? "basic" : t.plan);
  const [months, setMonths] = useState<1 | 3 | 6 | 12>(1);
  const [extra, setExtra] = useState(t.extra_trucks);
  const [method, setMethod] = useState<"transfer" | "stc_pay" | "cash" | "other">("transfer");
  const [reference, setReference] = useState("");
  const suggested = PRICE(plan, plan === "fleet" ? extra : 0) * months;
  const [amount, setAmount] = useState<string | null>(null); // null = المقترح
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const value = amount ?? String(suggested);

  const chip = (on: boolean) => cn("h-10 rounded-xl border-2 px-3 text-sm font-semibold", on ? "border-sky-600 bg-sky-50 text-sky-800" : "border-line bg-card text-ink-2");

  return (
    <form className="grid gap-3 rounded-xl border-2 border-sky-200 bg-sky-50/50 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = await activateSubscription({ tenantId: t.id, plan, months, amount: value, method, reference: reference || undefined, extraTrucks: extra });
          if (r.error) setError(r.error); else onDone();
        });
      }}>
      <div className="flex items-center justify-between">
        <p className="font-semibold">تفعيل «{t.name}»</p>
        <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="إلغاء" onClick={onDone}><X className="size-4" /></Button>
      </div>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="الباقة">
        {(Object.keys(PLAN) as Plan[]).map((p) => <button key={p} type="button" role="radio" aria-checked={plan === p} className={chip(plan === p)} onClick={() => { setPlan(p); setAmount(null); }}>{PLAN[p]}</button>)}
      </div>
      {plan === "fleet" ? (
        <label className="flex items-center gap-2 text-sm">
          <span className="flex-1">عربات زيادة فوق الـ 3 (129 ر.س لكل عربة)</span>
          <Input type="number" min={0} max={50} value={extra} onChange={(e) => { setExtra(Math.max(0, Math.min(50, Number(e.target.value) || 0))); setAmount(null); }} className="num h-10 w-20 text-center" />
        </label>
      ) : null}
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="المدة">
        {([1, 3, 6, 12] as const).map((m) => <button key={m} type="button" role="radio" aria-checked={months === m} className={chip(months === m)} onClick={() => { setMonths(m); setAmount(null); }}>{m === 12 ? "سنة" : `${m} ${m === 1 ? "شهر" : "شهور"}`}</button>)}
      </div>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="طريقة الدفع">
        {(Object.keys(METHOD) as (keyof typeof METHOD)[]).map((k) => <button key={k} type="button" role="radio" aria-checked={method === k} className={chip(method === k)} onClick={() => setMethod(k as typeof method)}>{METHOD[k]}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-sm">المبلغ (ر.س)
          <Input inputMode="decimal" dir="ltr" value={value} onChange={(e) => setAmount(normalizeNumber(e.target.value))} className="num h-11 text-center font-bold" />
        </label>
        <label className="grid gap-1 text-sm">رقم العملية (اختياري)
          <Input dir="ltr" value={reference} onChange={(e) => setReference(e.target.value.slice(0, 80))} className="h-11" />
        </label>
      </div>
      <Button type="submit" size="lg" disabled={pending || value === ""}>{pending ? <LoaderCircle className="animate-spin" /> : <Zap />} فعّل</Button>
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
    </form>
  );
}
