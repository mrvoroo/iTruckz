import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { Lightbulb } from "lucide-react";
import { NightPanel, PageSkeleton } from "@/components/kit";
import { PlatformLogin } from "@/components/platform/platform-login";
import { PlatformShell } from "@/components/platform/platform-shell";
import { BarChart } from "@/components/accounts/bar-chart";
import { N, PLAN, PLAN_PRICE, Panel, Ranked, Stat, pct, sar, type Plan, type Stats, type TenantRow } from "@/components/platform/shared";
import { PLATFORM_BASE, platformGate } from "@/lib/platform";
import { supabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "التسعير · لوحة المطوّر", robots: { index: false, follow: false } };

const median = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const BUCKETS = [{ key: "lt2", label: "< 2%", max: 2 }, { key: "2-5", label: "2–5%", max: 5 }, { key: "5-10", label: "5–10%", max: 10 }, { key: "gt10", label: "> 10%", max: Infinity }];
const BASIC_STAFF = 3;

// هل السعر مناسب؟ نقارن الاشتراك بمبيعات كل ترك، ونطلع مين يستاهل باقة أعلى
async function Pricing() {
  await connection();
  const gate = await platformGate();
  if (gate.state !== "ok") return <PlatformLogin enrolled={gate.enrolled} />;
  const base = PLATFORM_BASE;
  const supabase = await supabaseServer();
  const [{ data: rows }, { data: stats }] = await Promise.all([supabase.rpc("platform_tenants"), supabase.rpc("platform_stats", { p_days: 30 })]);
  const all = (rows ?? []) as TenantRow[];
  const s = stats as Stats | null;

  // الترك اللي باع فعلاً في آخر 30 يوم (المبيعات = تقريباً مبيعات شهر)
  const selling = all.filter((t) => N(t.sales) > 0 && t.status !== "suspended");
  // للتجربة: نحسب على سعر الباقة الأساسية (أقل حاجة هيدفعها)
  const priceOf = (t: TenantRow) => (t.status === "trial" ? PLAN_PRICE("basic") : N(t.price));
  const shares = selling.map((t) => ({ t, share: (100 * priceOf(t)) / N(t.sales) }));
  const med = median(shares.map((x) => x.share));
  const medSales = median(selling.map((t) => N(t.sales)));
  const arpu = s && N(s.paying) ? N(s.mrr) / N(s.paying) : 0;
  const buckets = BUCKETS.map((b, i) => {
    const min = i ? BUCKETS[i - 1].max : 0;
    const c = shares.filter((x) => x.share >= min && x.share < b.max).length;
    return { key: b.key, label: b.label, value: c, tip: `${c} ترك` };
  });

  const byPlan = (Object.keys(PLAN) as Plan[]).map((p) => {
    const g = all.filter((t) => t.status === "active" && t.plan === p);
    return { p, n: g.length, sales: g.length ? g.reduce((a, t) => a + N(t.sales), 0) / g.length : 0,
             staff: g.length ? g.reduce((a, t) => a + N(t.staff), 0) / g.length : 0, trucks: g.length ? g.reduce((a, t) => a + N(t.trucks), 0) / g.length : 0 };
  });

  // مرشحين للترقية: أساسي وعنده موظفين أكتر من حد الباقة أو مبيعات عالية
  const upsell = all.filter((t) => (t.status === "active" || t.status === "trial") && (t.plan === "basic" || t.status === "trial")
    && (N(t.staff) > BASIC_STAFF || N(t.trucks) > 1 || (medSales !== null && N(t.sales) > medSales * 2)))
    .sort((a, b) => N(b.sales) - N(a.sales)).slice(0, 10);

  const advice = med === null
    ? "للحين ما فيه مبيعات كافية نحكم عليها. إذا 5 تركات أو أكثر باعوا شهر، الرقم يصير واضح."
    : med < 2 ? `الاشتراك ${pct(med)} بس من مبيعات الترك العادي. السعر منخفض مقارنة بالقيمة: فيه مساحة ترفع السعر أو تدفع الناس للاحترافي.`
    : med <= 6 ? `الاشتراك حوالي ${pct(med)} من مبيعات الترك العادي. هذا سعر مناسب ومريح للعميل.`
    : `الاشتراك ${pct(med)} من مبيعات الترك العادي، وهذا عالي على التركات الصغيرة. فكّر في باقة أرخص أو خصم سنوي.`;

  return (
    <PlatformShell base={base} active="pricing">
      <div>
        <h1 className="font-display text-3xl font-bold">التسعير</h1>
        <p className="text-ink-3">الاشتراك كام في المية من مبيعات كل ترك، ومين يستاهل يترقى. الأرقام آخر 30 يوم.</p>
      </div>

      <NightPanel label="القراءة السريعة">
        <div className="flex gap-3.5">
          <Lightbulb aria-hidden className="size-7 shrink-0 text-saffron-400" />
          <div><h2 className="font-display text-xl font-bold">القراءة السريعة</h2><p className="mt-1 max-w-3xl text-lg leading-relaxed">{advice}</p></div>
        </div>
      </NightPanel>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="الاشتراك من مبيعات الترك (الوسيط)" value={pct(med)} hint={`على ${selling.length} ترك باع`} />
        <Stat label="مبيعات الترك العادي في الشهر" value={medSales === null ? "—" : sar(medSales)} hint="الوسيط" />
        <Stat label="متوسط اللي بيدفعه المشترك" value={sar(arpu)} hint="الدخل الشهري ÷ المشتركين" />
        <Stat label="تحويل التجربة لاشتراك" value={pct(s?.conversion ?? null)} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="الاشتراك كام % من مبيعات كل ترك">
          {selling.length ? <BarChart title="توزيع نسبة الاشتراك من المبيعات" bars={buckets} /> : <p className="text-sm text-ink-3">للحين ما فيه مبيعات</p>}
          <p className="text-xs text-ink-3">أقل من 5% يعتبر سعر مريح لأي نظام كاشير.</p>
        </Panel>
        <Panel title="كل باقة: متوسط المبيعات والاستخدام">
          <ul className="grid gap-2 text-sm">
            {byPlan.map((b) => (
              <li key={b.p} className="grid grid-cols-[1.2fr_1.4fr_1fr_1fr] items-center gap-2 rounded-2xl bg-muted p-3 text-center">
                <span className="text-start font-semibold">{PLAN[b.p]} <span className="num text-xs text-ink-3">({b.n})</span></span>
                <span><b className="block whitespace-nowrap">{sar(Math.round(b.sales))}</b><span className="text-xs text-ink-3">مبيعات</span></span>
                <span><b className="num block">{b.staff.toFixed(1)}</b><span className="text-xs text-ink-3">موظفين</span></span>
                <span><b className="num block">{b.trucks.toFixed(1)}</b><span className="text-xs text-ink-3">عربات</span></span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="أعلى نسبة اشتراك من المبيعات (ممكن يحسّون إنه غالي)">
          <Ranked rows={[...shares].sort((a, b) => b.share - a.share).slice(0, 8).map((x) => ({ name: x.t.name, value: x.share, sub: `مبيعات ${sar(N(x.t.sales))} · ${PLAN[x.t.plan]}`, href: `${base}/tenants/${x.t.id}` }))}
            format={(v) => pct(v)} />
        </Panel>
        <Panel title="مرشحين للترقية">
          <Ranked rows={upsell.map((t) => ({ name: t.name, value: N(t.sales), sub: `${t.status === "trial" ? "تجربة" : PLAN[t.plan]} · ${N(t.staff)} موظف · ${N(t.trucks)} عربة`, href: `${base}/tenants/${t.id}` }))}
            format={sar} empty="ما فيه مرشحين الحين" />
        </Panel>
      </div>
    </PlatformShell>
  );
}

export default function PricingPage() {
  return <Suspense fallback={<PageSkeleton width="max-w-6xl" rows={5} />}><Pricing /></Suspense>;
}
