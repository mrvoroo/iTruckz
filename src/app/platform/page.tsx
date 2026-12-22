import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { PlatformLogin } from "@/components/platform/platform-login";
import { PlatformShell } from "@/components/platform/platform-shell";
import { PeriodChips, parsePeriod } from "@/components/platform/period-chips";
import { EInvoiceAlert, type LateTruck } from "@/components/platform/einvoice-alert";
import { BarChart } from "@/components/accounts/bar-chart";
import { BUSINESS, N, PLAN, Panel, Ranked, Stat, pct, sar, type Plan, type Stats } from "@/components/platform/shared";
import { PLATFORM_BASE, platformGate } from "@/lib/platform";
import { supabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "لوحة المطوّر", robots: { index: false, follow: false } };

const shortDay = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

async function Overview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const gate = await platformGate();
  if (gate.state !== "ok") return <PlatformLogin enrolled={gate.enrolled} />;
  const base = PLATFORM_BASE;
  const days = parsePeriod((await searchParams).d);
  const supabase = await supabaseServer();
  const [{ data, error }, einvoice] = await Promise.all([supabase.rpc("platform_stats", { p_days: days }), supabase.rpc("platform_einvoice")]);
  const s = data as Stats | null;

  return (
    <PlatformShell base={base} active="overview">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">نظرة عامة</h1>
          <p className="text-sm text-ink-3">كل أرقام المنصة في مكان واحد.</p>
        </div>
        <PeriodChips href={(d) => `${base}?d=${d}`} active={days} />
      </div>
      <EInvoiceAlert rows={einvoice.error ? null : (einvoice.data as LateTruck[])} />
      {error || !s ? <p className="rounded-2xl bg-bad-bg p-4 font-semibold text-bad">ما قدرناش نجيب الأرقام.</p> : <Body s={s} days={days} />}
    </PlatformShell>
  );
}

function Body({ s, days }: { s: Stats; days: number }) {
  const arpu = N(s.paying) ? N(s.mrr) / N(s.paying) : 0;
  const statuses = [
    { name: "مشتركين", value: N(s.paying) }, { name: "في التجربة", value: N(s.trial) },
    { name: "التجربة خلصت وما دفعوش", value: N(s.trial_expired) }, { name: "الاشتراك خلص", value: N(s.expired) }, { name: "موقوفين", value: N(s.suspended) },
  ];
  const every = (n: number) => (n > 45 ? 10 : n > 20 ? 5 : n > 10 ? 2 : 1);
  return (
    <>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="الدخل الشهري المتكرر" value={sar(N(s.mrr))} hint={`متوسط المشترك ${sar(arpu)}`} />
        <Stat label={`دخل آخر ${days} يوم`} value={sar(N(s.income_period))} hint={`الإجمالي من البداية ${sar(N(s.income_total))}`} />
        <Stat label="مشتركين" value={String(N(s.paying))} hint={`من ${N(s.tenants)} ترك مسجّل`} tone="good" />
        <Stat label="تحويل التجربة لاشتراك" value={pct(s.conversion)} hint="من اللي خلّصوا تجربتهم" />
        <Stat label="مبيعات كل التركات" value={sar(N(s.gmv))} hint={`آخر ${days} يوم`} />
        <Stat label="الطلبات" value={String(N(s.orders))} hint={`${N(s.active_tenants)} ترك باع في الفترة`} />
        <Stat label="تسجيلات جديدة" value={String(N(s.signups))} hint={`في التجربة دلوقتي ${N(s.trial)}`} />
        <Stat label="عملاء التركات" value={String(N(s.customers))} hint={`${N(s.trucks)} عربة شغالة`} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="مبيعات كل التركات يومياً">
          <BarChart title="مبيعات كل التركات يومياً" labelEvery={every(s.series.length)}
            bars={s.series.map((d) => ({ key: d.day, label: shortDay(d.day), value: N(d.gmv), tip: sar(N(d.gmv)) }))} />
        </Panel>
        <Panel title="عدد الطلبات يومياً">
          <BarChart title="عدد الطلبات يومياً" labelEvery={every(s.series.length)}
            bars={s.series.map((d) => ({ key: d.day, label: shortDay(d.day), value: N(d.orders), tip: `${N(d.orders)} طلب · ${N(d.active)} ترك` }))} />
        </Panel>
        <Panel title="دخل الاشتراكات (آخر 12 شهر)">
          <BarChart title="دخل الاشتراكات الشهري"
            bars={s.income_months.map((m) => ({ key: m.month, label: MONTHS[Number(m.month.slice(5)) - 1].slice(0, 3), value: N(m.income), tip: sar(N(m.income)) }))} />
        </Panel>
        <Panel title="تسجيلات جديدة يومياً">
          <BarChart title="تسجيلات جديدة يومياً" labelEvery={every(s.series.length)}
            bars={s.series.map((d) => ({ key: d.day, label: shortDay(d.day), value: N(d.signups), tip: `${N(d.signups)} تسجيل` }))} />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="حالة التركات"><Ranked rows={statuses} format={String} /></Panel>
        <Panel title="المدن">
          <Ranked rows={s.city_mix.map((c) => ({ name: c.city, value: N(c.tenants), sub: `${N(c.paying)} مشترك` }))} format={String} />
        </Panel>
        <Panel title="النشاط والباقات">
          <Ranked rows={Object.entries(s.business_mix).map(([k, v]) => ({ name: BUSINESS[k] ?? k, value: N(v) })).sort((a, b) => b.value - a.value)} format={String} />
          <div className="border-t border-line pt-3">
            <p className="mb-2 text-sm font-semibold text-ink-2">المشتركين حسب الباقة</p>
            <Ranked rows={(Object.keys(PLAN) as Plan[]).map((p) => ({ name: PLAN[p], value: N(s.plan_mix?.[p]) }))} format={String} />
          </div>
        </Panel>
      </div>
    </>
  );
}

export default function PlatformPage(props: PageProps<"/platform">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Overview searchParams={props.searchParams} />
    </Suspense>
  );
}
