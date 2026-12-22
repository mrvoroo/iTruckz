import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ManageShell } from "@/components/truck/manage-shell";
import { BarChart } from "@/components/accounts/bar-chart";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager, today as businessDay } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";
import { cn } from "@/lib/utils";
import { EXPENSE_LABEL, PAYMENT_LABEL, money } from "@/components/orders/labels";

export const metadata: Metadata = { title: "التقارير" };

type Report = {
  revenue: number; net: number; refunds: number; discounts: number; waste: number; vat: number; cost: number; expenses: number; orders: number; cancelled: number; unpaid: number;
  by_method: Record<string, number>;
  transfers: { label: string; total: number; count: number }[];
  top_products: { name: string; qty: number; revenue: number; profit: number }[];
  hours: { hour: number; orders: number }[];
  staff: { name: string; orders: number; sales: number }[];
  customers: { plate: string; car: string; orders: number; paid: number }[];
  expenses_by: Record<string, number>;
  days: { day: string; revenue: number }[];
};

const PERIODS = [
  { key: "today", label: "النهارده" },
  { key: "7d", label: "آخر 7 أيام" },
  { key: "month", label: "الشهر ده" },
  { key: "last", label: "الشهر اللي فات" },
] as const;
type Period = (typeof PERIODS)[number]["key"];

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function range(p: Period, today: string): [string, string] {
  if (p === "7d") return [addDays(today, -6), today];
  const monthStart = `${today.slice(0, 8)}01`;
  if (p === "month") return [monthStart, today];
  if (p === "last") { const lastEnd = addDays(monthStart, -1); return [`${lastEnd.slice(0, 8)}01`, lastEnd]; }
  return [today, today];
}
const shortDay = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const hourLabel = (h: number) => (h === 0 ? "12ص" : h < 12 ? `${h}ص` : h === 12 ? "12م" : `${h - 12}م`);
const N = (v: unknown) => Number(v ?? 0);

async function Reports({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) redirect(`${base}/login`);
  if (!isManager(me.member.role)) redirect(base || "/");

  const sp = await searchParams;
  const period: Period = PERIODS.some((p) => p.key === sp.p) ? (sp.p as Period) : "today";
  const supabase = await supabaseServer();
  const { data: trucks } = await supabase.from("trucks").select("id, name").eq("active", true).order("created_at");
  const truck = typeof sp.truck === "string" && trucks?.some((t) => t.id === sp.truck) ? sp.truck : null;
  const [from, to] = range(period, businessDay(me.member));
  const { data, error } = await supabase.rpc("profit_report", { p_tenant: me.member.tenant.id, p_from: from, p_to: to, p_truck: truck });
  const r = data as Report | null;

  const href = (p: Period, t: string | null) => `${base}/reports?p=${p}${t ? `&truck=${t}` : ""}`;

  return (
    <ManageShell tenantName={me.member.tenant.name} base={base} title="التقارير" subtitle="الإيراد والتكلفة والمصاريف وصافي الربح، وأكتر حاجة بتتباع.">
      {/* الفلاتر: صف واحد فوق كل حاجة */}
      <nav className="grid gap-2" aria-label="الفترة">
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
          {PERIODS.map((p) => (
            <Link key={p.key} href={href(p.key, truck)} aria-current={period === p.key ? "page" : undefined}
              className={cn("h-10 shrink-0 rounded-full border-2 px-4 text-sm font-semibold leading-9", period === p.key ? "border-sky-600 bg-sky-50 text-sky-800" : "border-line bg-card text-ink-2")}>
              {p.label}
            </Link>
          ))}
        </div>
        {trucks && trucks.length > 1 ? (
          <div className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
            {[{ id: null, name: "كل العربات" }, ...trucks].map((t) => (
              <Link key={t.id ?? "all"} href={href(period, t.id)} aria-current={truck === t.id ? "page" : undefined}
                className={cn("h-9 shrink-0 rounded-full border px-3.5 text-sm font-semibold leading-8", truck === t.id ? "border-sky-600 bg-sky-600 text-white" : "border-line bg-card text-ink-2")}>
                {t.name}
              </Link>
            ))}
          </div>
        ) : null}
      </nav>

      {error || !r ? <p className="rounded-2xl bg-bad-bg p-4 font-semibold text-bad">ما قدرناش نجيب التقرير. جرّب تاني.</p> : <Body r={r} multiDay={from !== to} />}
    </ManageShell>
  );
}

function Body({ r, multiDay }: { r: Report; multiDay: boolean }) {
  const net = N(r.net);
  const avg = N(r.orders) ? N(r.revenue) / N(r.orders) : 0;
  const hours = r.hours ?? [];
  const minH = hours.length ? Math.min(...hours.map((h) => h.hour)) : 0;
  const maxH = hours.length ? Math.max(...hours.map((h) => h.hour)) : 0;
  const hourBars = hours.length
    ? Array.from({ length: maxH - minH + 1 }, (_, i) => {
        const h = minH + i;
        const c = hours.find((x) => x.hour === h)?.orders ?? 0;
        return { key: String(h), label: hourLabel(h), value: c, tip: `${c} طلب` };
      })
    : [];
  const methods = (["cash", "card", "transfer"] as const).map((k) => ({ name: PAYMENT_LABEL[k], value: N(r.by_method?.[k]) })).filter((m) => m.value > 0);
  const expenses = Object.entries(r.expenses_by ?? {}).map(([k, v]) => ({ name: EXPENSE_LABEL[k] ?? k, value: N(v) })).sort((a, b) => b.value - a.value);

  return (
    <div className="grid gap-4">
      {/* صافي الربح */}
      <section className="grid gap-4 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]">
        <div>
          <p className="text-sm text-ink-3">صافي الربح</p>
          <p className={cn("num font-display text-4xl font-bold", net < 0 && "text-bad")}>{money(Math.round(net * 100) / 100)} <small className="text-base font-normal text-ink-3">ر.س</small></p>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="الإيراد" value={N(r.revenue)} />
          {N(r.vat) ? <Stat label="الضريبة" value={-N(r.vat)} /> : null}
          <Stat label="تكلفة البضاعة" value={-N(r.cost)} />
          {N(r.waste) ? <Stat label="هدر (اتجهز واتلغى أو رجع)" value={-N(r.waste)} /> : null}
          <Stat label="المصاريف" value={-N(r.expenses)} />
        </dl>
      </section>

      <dl className="grid grid-cols-3 divide-x divide-x-reverse divide-line rounded-[var(--radius-card)] border border-line bg-card py-4 shadow-[var(--shadow-card)]">
        {[["طلب", String(N(r.orders))], ["متوسط الطلب", money(Math.round(avg * 100) / 100)], ["لسه ما اتدفعش", money(N(r.unpaid))]].map(([k, v]) => (
          <div key={k} className="grid place-items-center gap-0.5 px-2 text-center">
            <dd className="num font-display text-2xl font-bold">{v}</dd>
            <dt className="text-xs text-ink-3">{k}</dt>
          </div>
        ))}
      </dl>

      {N(r.orders) === 0 && N(r.expenses) === 0 ? (
        <p className="rounded-2xl bg-sky-50 p-4 text-center text-ink-2">مفيش طلبات في الفترة دي.</p>
      ) : null}

      {multiDay && r.days?.length > 1 ? (
        <Card title="الإيراد كل يوم">
          <BarChart title="الإيراد كل يوم" labelEvery={r.days.length > 14 ? 5 : r.days.length > 7 ? 2 : 1}
            bars={r.days.map((d) => ({ key: d.day, label: shortDay(d.day), value: N(d.revenue), tip: `${money(N(d.revenue))} ر.س` }))} />
        </Card>
      ) : null}

      {hourBars.length ? (
        <Card title="أوقات الزحمة">
          <BarChart title="عدد الطلبات كل ساعة" labelEvery={hourBars.length > 12 ? 2 : 1} bars={hourBars} />
        </Card>
      ) : null}

      {r.top_products?.length ? (
        <Card title="أكتر المنتجات">
          <Ranked rows={r.top_products.map((p) => ({ name: p.name, value: N(p.revenue), sub: `${N(p.qty)} قطعة · ربح ${money(N(p.profit))}` }))} />
        </Card>
      ) : null}

      {methods.length ? (
        <Card title="طرق الدفع">
          <Ranked rows={methods.map((m) => ({ name: m.name, value: m.value }))} />
          {r.transfers?.length ? (
            <div className="mt-2 grid gap-1 border-t border-line pt-3">
              <p className="text-sm font-semibold text-ink-2">التحويلات حسب الحساب</p>
              <Ranked rows={r.transfers.map((t) => ({ name: t.label, value: N(t.total), sub: `${N(t.count)} تحويل` }))} />
            </div>
          ) : null}
        </Card>
      ) : null}

      {r.staff?.length ? (
        <Card title="أداء الموظفين">
          <Ranked rows={r.staff.map((s) => ({ name: s.name, value: N(s.sales), sub: `${N(s.orders)} طلب` }))} />
        </Card>
      ) : null}

      {r.customers?.length ? (
        <Card title="أفضل العملاء">
          <Ranked rows={r.customers.map((c) => ({ name: c.plate, value: N(c.paid), sub: [c.car, `${N(c.orders)} طلب`].filter(Boolean).join(" · ") }))} />
        </Card>
      ) : null}

      {expenses.length ? (
        <Card title="المصاريف حسب البند">
          <Ranked rows={expenses} />
        </Card>
      ) : null}

      {N(r.cancelled) ? <p className="text-center text-sm text-ink-3">اتلغى <span className="num">{N(r.cancelled)}</span> طلب في الفترة دي (مش محسوبين في عدد الطلبات).</p> : null}
      {N(r.discounts) ? <p className="text-center text-sm text-ink-3">خصومات للعملاء <span className="num">{money(N(r.discounts))}</span> ر.س، ومخصومة من الإيراد.</p> : null}
      {N(r.refunds) ? <p className="text-center text-sm text-ink-3">رجع للعملاء <span className="num">{money(N(r.refunds))}</span> ر.س، ومخصومة من الإيراد.</p> : null}
      {N(r.vat) ? <p className="text-center text-xs text-ink-3">الأسعار شاملة ضريبة 15%، والضريبة اتطرحت من صافي الربح.</p> : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-muted p-3">
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className="num font-display text-lg font-bold">{value < 0 ? "−" : ""}{money(Math.abs(Math.round(value * 100) / 100))}</dd>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

/** قايمة مرتبة بعمود رفيع بلون واحد (القيمة مكتوبة جنبه، فاللون مش لوحده) */
function Ranked({ rows }: { rows: { name: string; value: number; sub?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="grid gap-3">
      {rows.map((r, i) => (
        <li key={`${r.name}-${i}`} className="grid gap-1">
          <div className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span>
            <span className="num shrink-0 font-display font-bold">{money(Math.round(r.value * 100) / 100)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-sky-600" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
          </div>
          {r.sub ? <span className="text-xs text-ink-3">{r.sub}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export default function ReportsPage(props: PageProps<"/t/[slug]/reports">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Reports params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
