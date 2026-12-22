import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { PlatformLogin } from "@/components/platform/platform-login";
import { PlatformShell } from "@/components/platform/platform-shell";
import { PeriodChips, parsePeriod } from "@/components/platform/period-chips";
import { EInvoiceAlert, type LateTruck } from "@/components/platform/einvoice-alert";
import { AppErrors, type AppError } from "@/components/platform/app-errors";
import { CertAlert, type EInvoiceLink } from "@/components/platform/einvoice-links";
import { BarChart } from "@/components/accounts/bar-chart";
import { BUSINESS, N, PLAN, Panel, Ranked, Stat, pct, sar, type Plan, type Stats } from "@/components/platform/shared";
import { NightPanel, Notice, PageSkeleton } from "@/components/kit";
import { money } from "@/components/orders/labels";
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
  const [{ data, error }, einvoice, links, errors] = await Promise.all([
    supabase.rpc("platform_stats", { p_days: days }), supabase.rpc("platform_einvoice"), supabase.rpc("platform_einvoice_links"), supabase.rpc("platform_errors"),
  ]);
  const s = data as Stats | null;

  return (
    <PlatformShell base={base} active="overview">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">نظرة عامة</h1>
          <p className="text-ink-3">كل أرقام المنصة في مكان واحد.</p>
        </div>
        <PeriodChips href={(d) => `${base}?d=${d}`} active={days} />
      </div>
      <EInvoiceAlert rows={einvoice.error ? null : (einvoice.data as LateTruck[])} />
      <CertAlert rows={links.error ? null : (links.data as EInvoiceLink[])} />
      <AppErrors rows={errors.error ? null : (errors.data as AppError[])} />
      {error || !s ? <Notice tone="bad" role="alert">ما قدرنا نجيب الأرقام.</Notice> : <Body s={s} days={days} />}
    </PlatformShell>
  );
}

function Body({ s, days }: { s: Stats; days: number }) {
  const arpu = N(s.paying) ? N(s.mrr) / N(s.paying) : 0;
  const statuses = [
    { name: "مشتركين", value: N(s.paying) }, { name: "في التجربة", value: N(s.trial) },
    { name: "التجربة خلصت وما دفعوا", value: N(s.trial_expired) }, { name: "الاشتراك خلص", value: N(s.expired) }, { name: "موقوفين", value: N(s.suspended) },
  ];
  const every = (n: number) => (n > 45 ? 10 : n > 20 ? 5 : n > 10 ? 2 : 1);
  return (
    <>
      <NightPanel label="الاشتراكات" className="sm:flex sm:flex-wrap sm:items-end sm:justify-between sm:gap-8">
        <div>
          <h2 className="text-night-ink-2">الدخل الشهري المتكرر</h2>
          <p className="mt-1 flex items-baseline gap-2 font-display text-6xl font-bold leading-none tracking-tight">
            <span className="num">{money(N(s.mrr))}</span> <span className="text-xl font-semibold text-night-ink-2">ريال</span>
          </p>
          <p className="mt-2 text-sm text-night-ink-2">متوسط المشترك {sar(arpu)}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-3 border-t border-white/10 pt-4 sm:border-0 sm:pt-0">
          <div><dt className="text-sm text-night-ink-2">مشتركين</dt><dd className="font-display text-3xl font-bold"><span className="num">{N(s.paying)}</span> <small className="text-sm font-semibold text-night-ink-2">من {N(s.tenants)} ترك</small></dd></div>
          <div><dt className="text-sm text-night-ink-2">دخل آخر {days} يوم</dt><dd className="font-display text-3xl font-bold"><span className="num">{money(N(s.income_period))}</span> <small className="block text-sm font-semibold text-night-ink-2">من البداية {sar(N(s.income_total))}</small></dd></div>
        </dl>
      </NightPanel>

      <section aria-label="أرقام الفترة" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="تحويل التجربة لاشتراك" value={pct(s.conversion)} hint="من اللي خلّصوا تجربتهم" />
        <Stat label="مبيعات كل التركات" value={sar(N(s.gmv))} hint={`آخر ${days} يوم`} />
        <Stat label="الطلبات" value={String(N(s.orders))} hint={`${N(s.active_tenants)} ترك باع في الفترة`} />
        <Stat label="تسجيلات جديدة" value={String(N(s.signups))} hint={`في التجربة الحين ${N(s.trial)}`} />
        <Stat label="عملاء التركات" value={String(N(s.customers))} hint={`${N(s.trucks)} عربة شغالة`} wide />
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
          <BarChart title="دخل الاشتراكات الشهري" labelEvery={2}
            bars={s.income_months.map((m) => ({ key: m.month, label: MONTHS[Number(m.month.slice(5)) - 1].slice(0, 8), value: N(m.income), tip: sar(N(m.income)) }))} />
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
    <Suspense fallback={<PageSkeleton width="max-w-6xl" rows={5} />}>
      <Overview searchParams={props.searchParams} />
    </Suspense>
  );
}
