import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { BellRing, ChartColumn, ChefHat, ChevronLeft, CircleCheck, Clock, Download, FileText, Lightbulb, Printer, Receipt, Truck as TruckIcon, UserSearch, Users, UtensilsCrossed, Wallet } from "lucide-react";
import { Card, EmptyState, listCard, NightPanel, PageSkeleton } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Delta, Failed, HALF, Question, ReportShell, sar, Section, Tile } from "@/components/reports/parts";
import { DaysChart } from "@/components/reports/money-views";
import { insightText, tomorrowText } from "@/components/reports/insight";
import type { Brief, Customers, Kitchen, Menu, Profit, StaffRow } from "@/components/reports/types";
import { BarChart } from "@/components/accounts/bar-chart";
import { reportCtx } from "@/lib/report-data";
import { daysBetween, hourShort, nCustomers, nOrders, plural, reportQuery, versus } from "@/lib/reports";

export const metadata: Metadata = { title: "التقارير" };

// أول شاشة: 10 ثواني تعرف فيها كسبت كم، وفيه شي غلط ولا لا، ووش تسوي بكرة
async function Reports({ params, searchParams }: PageProps<"/t/[slug]/reports">) {
  const { slug } = await params;
  const ctx = await reportCtx(slug, await searchParams);
  const [p, b] = await Promise.all([ctx.rpc<Profit>("profit_report"), ctx.rpc<Brief>("owner_brief", { p_truck: ctx.truck })]);
  const q = reportQuery(ctx.range, ctx.truck), tips = b ? [insightText(b.insight), tomorrowText(b.tomorrow)].filter((x) => x !== null) : [];
  const quiet = daysBetween(ctx.range.from, ctx.range.to) > 62; // فترة طويلة: الأجوبة القصيرة جوه كل تقرير بس
  const answer = (fallback: string, get: () => Promise<string | null>) => quiet ? fallback : <Suspense fallback={fallback}><Answer get={get} fallback={fallback} /></Suspense>;

  return (
    <ReportShell ctx={ctx} title="التقارير">
      {!p || !b ? <Failed /> : (
        <>
          <div className={HALF}><NightPanel label="الصافي">
            <div>
              <p className="text-night-ink-2">الصافي لك بعد كل شي</p>
              <p className="mt-1 flex items-baseline gap-2 font-display text-6xl font-bold leading-none tracking-tight sm:text-7xl"><span className="num">{sar(p.net)}</span> <span className="text-xl font-semibold text-night-ink-2">ر.س</span></p>
              <div className="mt-3"><Delta dark change={p.change.net} vs={versus(p.previous.from, p.previous.to, p.partial)} /></div>
            </div>
            <dl className="grid grid-cols-3 gap-3 border-t border-white/15 pt-4">
              {([["المبيعات", sar(p.revenue), ctx.orders("revenue")], ["الطلبات", sar(p.orders), ctx.orders("orders")], ["متوسط الطلب", p.avg_order === null ? "—" : sar(p.avg_order), null]] as const).map(([k, v, href]) => (
                <div key={k} className="relative">
                  <dt className="flex items-center gap-0.5 text-sm text-night-ink-2">{k}{href ? <ChevronLeft aria-hidden className="size-3.5" /> : null}</dt>
                  <dd className="font-display text-xl font-bold sm:text-2xl"><span className="num">{v}</span>{href ? <Link href={href} aria-label={`طلبات ${k}`} className="absolute -inset-1.5 rounded-lg" /> : null}</dd>
                </div>
              ))}
            </dl>
          </NightPanel></div>

          <div className={`grid gap-4 ${HALF}`}>
          <div className="grid grid-cols-2 gap-2.5">
            <Tile href={ctx.link("cash")} label="الكاش اللي المفروض معك" value={sar(b.cash)} hint={b.open_shifts ? "في الدرج الحين" : b.has_shifts ? "ما فيه وردية مفتوحة" : "ابدأ وردية عشان نحسبه"} />
            <Link href={`${ctx.base}/alerts`} className="grid min-h-20 content-center gap-1 rounded-2xl bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-line/70 transition-transform duration-150 active:scale-[0.98]">
              <span className="flex items-center justify-between gap-1 text-sm text-ink-3">التنبيهات<ChevronLeft aria-hidden className="size-4 text-sky-700" /></span>
              <span className={`flex items-center gap-2 font-display text-2xl font-bold leading-tight ${b.alerts_bad ? "text-bad" : b.alerts ? "text-warn" : "text-good"}`}>
                {b.alerts ? <><BellRing aria-hidden className="size-6" /><span className="num">{b.alerts}</span></> : <><CircleCheck aria-hidden className="size-6" /> تمام</>}
              </span>
              <span className="text-xs text-ink-3">{b.alerts_bad ? <><span className="num">{b.alerts_bad}</span> منها مهم، شوفها الحين</> : b.alerts ? "تحتاج نظرة منك" : "ما فيه شي يقلق"}</span>
            </Link>
          </div>

          {tips.length ? (
            <Card className="flex gap-3 bg-saffron-200 text-saffron-900 ring-saffron-400/50">
              <Lightbulb aria-hidden className="mt-0.5 size-6 shrink-0" />
              <div className="grid gap-1.5 leading-relaxed">{tips.map((t, i) => <p key={t} className={i === 0 ? "font-bold" : ""}>{t}.</p>)}</div>
            </Card>
          ) : null}
          </div>

          {p.revenue === 0 && p.orders === 0 ? <div className={HALF}><EmptyState icon={ChartColumn} title="ما فيه بيع في هذي الفترة" text="أول طلب يندفع يطلع هنا على طول." /></div>
            : p.days.length > 1 ? <Section title="المبيعات كل يوم"><DaysChart days={p.days} /></Section>
            : p.hours.length > 1 ? (
              <Section title="الطلبات كل ساعة">
                <BarChart peak title="الطلبات كل ساعة" labelEvery={p.hours.length > 12 ? 2 : 1} bars={[...p.hours].sort((x, y) => ((x.hour + 18) % 24) - ((y.hour + 18) % 24)).map((h) => ({ key: String(h.hour), label: hourShort(h.hour), value: h.orders, tip: nOrders(h.orders) }))} />
              </Section>
            ) : null}

          <section aria-labelledby="ask" className={`grid gap-3 lg:row-span-2 ${HALF}`}>
            <h2 id="ask" className="px-1 font-display text-xl font-bold">وش تبي تعرف؟</h2>
            <ul className={listCard}>
              <Question href={ctx.link("profit")} icon={ChartColumn} title="كم كسبت فعلاً؟" answer={p.margin_pct === null || Math.abs(p.margin_pct) > 100 ? "من المبيعات لين الصافي، سطر سطر" : p.margin_pct < 0 ? `تخسر ${sar(Math.abs(p.margin_pct))} في كل 100 ريال` : `يبقى لك ${sar(p.margin_pct)} من كل 100 ريال`} />
              <Question href={ctx.link("cash")} icon={Wallet} title="فلوسي وين؟" answer="حركة الكاش، وكل حساب بنكي وتحويلاته" />
              <Question href={ctx.link("staff")} icon={UserSearch} title="كيف شغل الموظفين؟" answer={answer("عجز، إلغاء، خصم، مرتجع لكل موظف", async () => staffAnswer(await ctx.rpc("staff_report")))} />
              <Question href={ctx.link("menu")} icon={UtensilsCrossed} title="وش أبيع أكثر؟" answer={answer("ربح كل صنف، ووش تشيل", async () => menuAnswer(await ctx.rpc("menu_report")))} />
              <Question href={ctx.link("times")} icon={Clock} title="متى أشتغل؟" answer="أقوى يوم وساعة، وكم لازم تبيع في اليوم" />
              {ctx.trucks.length > 1 ? <Question href={ctx.link("trucks")} icon={TruckIcon} title="أي عربة أحسن؟" answer="صافي كل عربة بعد نصيبها من المصاريف" /> : null}
              <Question href={ctx.link("customers")} icon={Users} title="عملائي يرجعون؟" answer={answer("الجديد والراجع واللي بطّل يجي", async () => customersAnswer(await ctx.rpc("customers_report")))} />
              <Question href={ctx.link("kitchen")} icon={ChefHat} title="المطبخ سريع؟" answer={answer("كم ياخذ الطلب، وأبطأ الساعات", async () => kitchenAnswer(await ctx.rpc("kitchen_report")))} />
              <Question href={`${ctx.base}/reports/vat`} icon={Receipt} title="كم الضريبة؟" answer="أرقام إقرار كل ربع جاهزة" />
            </ul>
          </section>

          <section aria-labelledby="out" className={`grid gap-3 ${HALF}`}>
            <h2 id="out" className="px-1 font-display text-lg font-bold">خذها معك</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <Button asChild variant="outline" size="xl"><a href={`${ctx.base}/reports/export?${q}`} download><Download aria-hidden /> ملف إكسل</a></Button>
              <Button asChild variant="outline" size="xl"><Link href={`${ctx.base}/reports/print?${q}`}><Printer aria-hidden /> طباعة أو PDF</Link></Button>
            </div>
            <p className="flex items-center gap-1.5 px-1 text-sm text-ink-3"><FileText aria-hidden className="size-4" /> كل التقارير لنفس الفترة، تنفع للمحاسب.</p>
          </section>
        </>
      )}
    </ReportShell>
  );
}

async function Answer({ get, fallback }: { get: () => Promise<string | null>; fallback: string }) { return (await get()) ?? fallback; }
function staffAnswer(r: { staff: StaffRow[] } | null) {
  const bad = r?.staff.filter((s) => s.flags.length) ?? [];
  return !r?.staff.length ? null : bad.length === 0 ? "ما فيه شي يلفت النظر" : bad.length === 1 ? `${bad[0].name} يحتاج منك نظرة` : `${plural(bad.length, "موظف", "موظفين", "موظفين", "موظف")} يحتاجون منك نظرة`;
}
function menuAnswer(r: Menu | null) {
  const top = r && [...r.products].filter((p) => p.qty > 0).sort((a, b) => b.profit - a.profit)[0];
  return top ? `أكثر صنف يكسّبك: ${top.name}` : null;
}
function customersAnswer(r: Customers | null) {
  return r?.lost_count ? `${nCustomers(r.lost_count)} غايبين من 30 يوم` : null;
}
function kitchenAnswer(r: Kitchen | null) { return r?.median ? `الطلب العادي ياخذ حوالي ${Math.round(r.median)} دقيقة` : null; }

export default function Page(props: PageProps<"/t/[slug]/reports">) {
  return <Suspense fallback={<PageSkeleton width="max-w-3xl" rows={5} />}><Reports {...props} /></Suspense>;
}
