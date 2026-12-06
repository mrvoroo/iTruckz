import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { PlatformLogin } from "@/components/platform/platform-login";
import { PlatformShell } from "@/components/platform/platform-shell";
import { N, Panel, Ranked, Stat, fmtDay, pct, sar, type TenantRow } from "@/components/platform/shared";
import { platformBase, platformGate } from "@/lib/platform";
import { supabaseServer } from "@/lib/supabase/server";
import { requestTime } from "@/lib/subscription";

export const metadata: Metadata = { title: "الجودة · لوحة المطوّر", robots: { index: false, follow: false } };
const DAY = 86_400_000;

// الجودة: مين بطّل يستخدم، ومين المطبخ عنده بطيء، ومين بيلغي كتير، ومين الكاش عنده مش مظبوط
async function Quality() {
  await connection();
  const gate = await platformGate();
  if (gate.state !== "ok") return <PlatformLogin step={gate.state} enrolled={gate.state === "mfa" ? gate.enrolled : undefined} />;
  const base = platformBase()!;
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("platform_tenants");
  const now = requestTime();
  const all = ((data ?? []) as TenantRow[]).filter((t) => t.status !== "suspended");
  const live = all.filter((t) => t.active);

  const totalOrders = all.reduce((a, t) => a + N(t.orders), 0);
  const totalCancelled = all.reduce((a, t) => a + N(t.cancelled), 0);
  const prepWeighted = all.filter((t) => t.prep_min !== null && N(t.orders));
  const prep = prepWeighted.length ? prepWeighted.reduce((a, t) => a + N(t.prep_min) * N(t.orders), 0) / prepWeighted.reduce((a, t) => a + N(t.orders), 0) : null;
  const offline = all.reduce((a, t) => a + N(t.offline), 0);
  const activeWeek = live.filter((t) => t.last_order_at && now - Date.parse(t.last_order_at) < 7 * DAY).length;

  // في خطر يمشي: حسابه شغال، وسجّل من أكتر من 3 أيام، وما باعش آخر 7 أيام
  const atRisk = live.filter((t) => now - Date.parse(t.created_at) > 3 * DAY && (!t.last_order_at || now - Date.parse(t.last_order_at) > 7 * DAY))
    .sort((a, b) => Date.parse(a.last_order_at ?? a.created_at) - Date.parse(b.last_order_at ?? b.created_at));
  const slow = all.filter((t) => N(t.prep_min) > 10 && N(t.orders) >= 10).sort((a, b) => N(b.prep_min) - N(a.prep_min));
  const cancels = all.map((t) => ({ t, rate: N(t.orders) + N(t.cancelled) ? (100 * N(t.cancelled)) / (N(t.orders) + N(t.cancelled)) : 0 }))
    .filter((x) => x.rate > 10 && N(x.t.orders) >= 10).sort((a, b) => b.rate - a.rate);
  const cash = all.filter((t) => N(t.shift_gap) > 50).sort((a, b) => N(b.shift_gap) - N(a.shift_gap));
  const net = all.map((t) => ({ t, share: N(t.orders) ? (100 * N(t.offline)) / N(t.orders) : 0 })).filter((x) => x.share > 20 && N(x.t.orders) >= 10).sort((a, b) => b.share - a.share);

  const link = (t: TenantRow) => `${base}/tenants/${t.id}`;

  return (
    <PlatformShell base={base} active="quality">
      <div>
        <h1 className="font-display text-2xl font-bold">الجودة</h1>
        <p className="text-sm text-ink-3">إشارات بدري عن مشاكل الاستخدام والتشغيل. الأرقام آخر 30 يوم.</p>
      </div>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="تركات باعت آخر 7 أيام" value={`${activeWeek} / ${live.length}`} hint="من الحسابات الشغالة" tone={live.length && activeWeek / live.length < 0.6 ? "warn" : "good"} />
        <Stat label="متوسط وقت التجهيز" value={prep === null ? "—" : `${Math.round(prep * 10) / 10} د`} tone={N(prep) > 10 ? "warn" : undefined} />
        <Stat label="نسبة الإلغاء" value={pct(totalOrders + totalCancelled ? (100 * totalCancelled) / (totalOrders + totalCancelled) : null)} />
        <Stat label="طلبات اترفعت بعد انقطاع النت" value={String(offline)} hint={pct(totalOrders ? (100 * offline) / totalOrders : null)} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`في خطر يمشي (${atRisk.length})`}>
          <p className="-mt-1 text-xs text-ink-3">حسابه شغال بس ما باعش آخر 7 أيام. كلّمه واعرف السبب.</p>
          <Ranked rows={atRisk.map((t) => ({ name: t.name, value: Math.floor((now - Date.parse(t.last_order_at ?? t.created_at)) / DAY),
            sub: t.last_order_at ? `آخر طلب ${fmtDay(t.last_order_at)}` : `سجّل ${fmtDay(t.created_at)} وما باعش خالص`, href: link(t) }))}
            format={(v) => `${v} يوم`} empty="كل التركات الشغالة باعت الأسبوع ده" />
        </Panel>
        <Panel title={`المطبخ بطيء (${slow.length})`}>
          <p className="-mt-1 text-xs text-ink-3">متوسط التجهيز أكتر من 10 دقايق.</p>
          <Ranked rows={slow.map((t) => ({ name: t.name, value: N(t.prep_min), sub: `${N(t.orders)} طلب`, href: link(t) }))} format={(v) => `${v} د`} empty="مفيش" />
        </Panel>
        <Panel title={`إلغاء عالي (${cancels.length})`}>
          <p className="-mt-1 text-xs text-ink-3">أكتر من 10% من الطلبات بتتلغي.</p>
          <Ranked rows={cancels.map((x) => ({ name: x.t.name, value: x.rate, sub: `${N(x.t.cancelled)} ملغي من ${N(x.t.orders) + N(x.t.cancelled)}`, href: link(x.t) }))} format={(v) => pct(v)} empty="مفيش" />
        </Panel>
        <Panel title={`فروقات في الكاش (${cash.length})`}>
          <p className="-mt-1 text-xs text-ink-3">مجموع العجز والزيادة في تقفيل الورديات أكتر من 50 ريال.</p>
          <Ranked rows={cash.map((t) => ({ name: t.name, value: N(t.shift_gap), href: link(t) }))} format={sar} empty="مفيش" />
        </Panel>
        <Panel title={`النت بيقطع كتير (${net.length})`} className="lg:col-span-2">
          <p className="-mt-1 text-xs text-ink-3">أكتر من 20% من طلباتهم اتعملت والنت قاطع. ممكن موقعهم ضعيف أو محتاجين راوتر.</p>
          <Ranked rows={net.map((x) => ({ name: x.t.name, value: x.share, sub: `${N(x.t.offline)} من ${N(x.t.orders)} طلب · ${x.t.city ?? "—"}`, href: link(x.t) }))} format={(v) => pct(v)} empty="مفيش" />
        </Panel>
      </div>
    </PlatformShell>
  );
}

export default function QualityPage() {
  return <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}><Quality /></Suspense>;
}
