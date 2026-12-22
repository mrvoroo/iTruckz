import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { ChevronRight, ExternalLink, MapPin } from "lucide-react";
import { Card, PageSkeleton } from "@/components/kit";
import { PlatformLogin } from "@/components/platform/platform-login";
import { PlatformShell } from "@/components/platform/platform-shell";
import { TenantActions } from "@/components/platform/tenant-actions";
import { EInvoiceLinkPanel, type EInvoiceLink } from "@/components/platform/einvoice-links";
import { BarChart } from "@/components/accounts/bar-chart";
import { BUSINESS, METHOD, N, PLAN, Panel, Pill, Ranked, Stat, fmtDay, pct, sar, subState, type Plan } from "@/components/platform/shared";
import { EXPENSE_LABEL } from "@/components/orders/labels";
import { PLATFORM_BASE, platformGate } from "@/lib/platform";
import { supabaseServer } from "@/lib/supabase/server";
import { requestTime } from "@/lib/subscription";
import { ROOT_DOMAIN } from "@/lib/env";
import { requestHost } from "@/lib/session";

export const metadata: Metadata = { title: "ترك · لوحة المطوّر", robots: { index: false, follow: false } };

type Detail = {
  tenant: { id: string; name: string; slug: string; city: string | null; business_type: string; plan: Plan; status: string; extra_trucks: number;
    trial_ends_at: string; paid_until: string | null; created_at: string; active: boolean; price: number; has_vat: boolean };
  owner: { name: string; email: string } | null;
  subscriptions: { plan: Plan; amount: number; method: string; reference: string | null; from: string; until: string; at: string }[];
  totals: { orders: number; sales: number; cost: number; expenses: number; cancelled: number; customers: number; new_customers: number;
    repeat_customers: number; prep_min: number | null; offline: number; invoices: number };
  days: { day: string; orders: number; sales: number }[];
  hours: { hour: number; orders: number }[];
  top_products: { name: string; qty: number; revenue: number }[];
  trucks: { name: string; active: boolean; orders: number; sales: number; location: { name: string; lat: number | null; lng: number | null; since: string } | null }[];
  staff: Record<string, number>; methods: Record<string, number>; expenses_by: Record<string, number>;
  activity: { action: string; entity: string; at: string }[];
};

const ROLE: Record<string, string> = { owner: "مالك", admin: "أدمن", runner: "مندوب", kitchen: "مطبخ" };
const ENTITY: Record<string, string> = { order: "طلب", shift: "وردية", expenses: "مصروف", products: "منتج", memberships: "موظف", categories: "تصنيف",
  trucks: "عربة", bank_accounts: "حساب بنكي", tenant: "الحساب", subscription: "اشتراك", customer: "بيانات عميل", einvoice: "الفاتورة الإلكترونية" };
const ACTION: Record<string, string> = { insert: "إضافة", update: "تعديل", delete: "حذف", cancel: "إلغاء", payment: "دفع", payment_method: "تغيير دفع", late_upload: "رفع متأخر", late_cash: "كاش متأخر", outside_shift: "كاش برّا الوردية", old_price: "سعر قديم", price_mismatch: "فرق سعر", open: "فتح", close: "تقفيل",
  create: "تسجيل", activate: "تفعيل", suspend: "إيقاف", resume: "رجوع", extend_trial: "مدّ التجربة", erase: "مسح", state: "إيقاف أو تشغيل", linked: "ربط", save_keys: "حفظ الشهادة" };
const shortDay = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const hourLabel = (h: number) => (h === 0 ? "12ص" : h < 12 ? `${h}ص` : h === 12 ? "12م" : `${h - 12}م`);

async function TenantDetail({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const gate = await platformGate();
  if (gate.state !== "ok") return <PlatformLogin enrolled={gate.enrolled} />;
  const base = PLATFORM_BASE;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await supabaseServer();
  const [{ data }, links] = await Promise.all([supabase.rpc("platform_tenant", { p_id: id }), supabase.rpc("platform_einvoice_links", { p_tenant: id })]);
  const d = data as Detail | null;
  if (!d) notFound();

  const t = d.tenant;
  const s = subState(t, requestTime());
  const x = d.totals;
  const profit = N(x.sales) - N(x.cost) - N(x.expenses);
  const avg = N(x.orders) ? N(x.sales) / N(x.orders) : 0;
  const host = (await requestHost()) ?? "";
  const onRoot = ROOT_DOMAIN.includes(".") && host.split(":")[0].endsWith(ROOT_DOMAIN.split(":")[0]);
  const url = onRoot ? `https://${t.slug}.${ROOT_DOMAIN}` : `/t/${t.slug}`;
  const hours = d.hours ?? [];
  const minH = hours.length ? Math.min(...hours.map((h) => h.hour)) : 0;
  const maxH = hours.length ? Math.max(...hours.map((h) => h.hour)) : 0;

  return (
    <PlatformShell base={base} active="tenants">
      <Link href={`${base}/tenants`} className="-my-2 inline-flex min-h-12 w-fit items-center gap-1 pe-3 text-sm font-semibold text-sky-700"><ChevronRight className="size-4" /> كل التركات</Link>

      <Card className="grid gap-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-3xl font-bold">{t.name}</h1>
            <p className="mt-1 text-sm text-ink-3">{[t.city ?? "مدينة غير محددة", BUSINESS[t.business_type] ?? t.business_type, `سجّل ${fmtDay(t.created_at)}`].join(" · ")}</p>
            <a href={url} target="_blank" rel="noopener noreferrer" dir="ltr" className="-mb-2 inline-flex min-h-12 items-center gap-1 text-sm font-semibold text-sky-700">{t.slug} <ExternalLink className="size-3.5" /></a>
          </div>
          <Pill tone={s.tone}>{s.label}</Pill>
        </div>
        <dl className="grid grid-cols-2 gap-4 rounded-2xl bg-muted p-4 text-sm sm:grid-cols-4 [&_dt]:text-ink-2">
          <div><dt className="text-ink-3">المالك</dt><dd className="font-semibold">{d.owner?.name ?? "—"}</dd><dd dir="ltr" className="truncate text-end text-xs text-ink-2">{d.owner?.email}</dd></div>
          <div><dt className="text-ink-3">الباقة</dt><dd className="font-semibold">{PLAN[t.plan]} · {sar(N(t.price))} / شهر</dd></div>
          <div><dt className="text-ink-3">{t.status === "trial" ? "التجربة تخلص" : "مدفوع لحد"}</dt><dd className="font-semibold">{t.status === "trial" ? fmtDay(t.trial_ends_at) : t.paid_until ? fmtDay(t.paid_until) : "—"}</dd></div>
          <div><dt className="text-ink-3">دفع لنا من البداية</dt><dd className="font-semibold">{sar(d.subscriptions.reduce((a, b) => a + N(b.amount), 0))}</dd></div>
        </dl>
        <TenantActions t={{ id: t.id, name: t.name, status: t.status, plan: t.plan, extra_trucks: t.extra_trucks }} />
      </Card>

      {((links.data ?? []) as EInvoiceLink[]).map((l) => <EInvoiceLinkPanel key={l.id} link={l} />)}

      <h2 className="px-1 font-display text-xl font-bold">آخر 30 يوم</h2>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="المبيعات" value={sar(N(x.sales))} hint={`متوسط الطلب ${sar(avg)}`} />
        <Stat label="صافي ربح الترك" value={sar(profit)} hint="المبيعات − التكلفة − المصاريف" tone={profit < 0 ? "bad" : undefined} />
        <Stat label="الطلبات" value={String(N(x.orders))} hint={`ملغي ${N(x.cancelled)} (${pct(N(x.orders) + N(x.cancelled) ? (100 * N(x.cancelled)) / (N(x.orders) + N(x.cancelled)) : null)})`} />
        <Stat label="العملاء" value={String(N(x.customers))} hint={`جدد ${N(x.new_customers)} · رجعوا ${pct(N(x.customers) ? (100 * N(x.repeat_customers)) / N(x.customers) : null)}`} />
        <Stat label="وقت التجهيز" value={x.prep_min === null ? "—" : `${x.prep_min} د`} hint="من الطلب لحد ما يجهز" tone={N(x.prep_min) > 10 ? "warn" : undefined} />
        <Stat label="طلبات بدون نت" value={String(N(x.offline))} hint="ارتفعت متأخر" />
        <Stat label="فواتير طلعت" value={String(N(x.invoices))} hint={t.has_vat ? "مسجّل ضريبياً" : "غير مسجّل ضريبياً"} />
        <Stat label="المصاريف" value={sar(N(x.expenses))} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="المبيعات يومياً">
          <BarChart title="المبيعات يومياً" labelEvery={5} bars={d.days.map((v) => ({ key: v.day, label: shortDay(v.day), value: N(v.sales), tip: `${sar(N(v.sales))} · ${N(v.orders)} طلب` }))} />
        </Panel>
        <Panel title="أوقات الزحمة">
          {hours.length ? (
            <BarChart title="الطلبات كل ساعة" labelEvery={maxH - minH > 12 ? 2 : 1}
              bars={Array.from({ length: maxH - minH + 1 }, (_, i) => { const h = minH + i; const c = hours.find((v) => v.hour === h)?.orders ?? 0; return { key: String(h), label: hourLabel(h), value: c, tip: `${c} طلب` }; })} />
          ) : <p className="text-sm text-ink-3">ما فيه طلبات للحين</p>}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="أكثر المنتجات">
          <Ranked rows={d.top_products.map((p) => ({ name: p.name, value: N(p.revenue), sub: `${N(p.qty)} قطعة` }))} />
        </Panel>
        <Panel title="العربات والأماكن">
          <ul className="grid gap-2">
            {d.trucks.map((k, i) => (
              <li key={i} className="grid gap-0.5 rounded-2xl bg-muted p-3.5 text-sm">
                <p className="flex items-center gap-2 font-semibold">{k.name}{!k.active ? <Pill tone="bg-card text-ink-3">متوقفة</Pill> : null}<span className="ms-auto">{sar(N(k.sales))}</span></p>
                <p className="flex items-center gap-1 text-xs text-ink-2"><MapPin className="size-3.5" />
                  {k.location ? (k.location.lat && k.location.lng
                    ? <a className="text-sky-700 underline" target="_blank" rel="noopener noreferrer" href={`https://maps.google.com/?q=${k.location.lat},${k.location.lng}`}>{k.location.name}</a>
                    : k.location.name) : "المكان ما تحدّد للحين"} · {N(k.orders)} طلب</p>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="الفريق وطرق الدفع">
          <Ranked rows={Object.entries(d.staff).map(([k, v]) => ({ name: ROLE[k] ?? k, value: N(v) }))} format={String} />
          <div className="border-t border-line pt-3">
            <Ranked rows={Object.entries(d.methods).map(([k, v]) => ({ name: METHOD[k] ?? k, value: N(v) })).sort((a, b) => b.value - a.value)} empty="ما فيه مدفوعات" />
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="المصاريف حسب البند">
          <Ranked rows={Object.entries(d.expenses_by).map(([k, v]) => ({ name: EXPENSE_LABEL[k] ?? k, value: N(v) })).sort((a, b) => b.value - a.value)} empty="ما سجّل مصاريف" />
        </Panel>
        <Panel title="الاشتراكات اللي دفعها">
          {d.subscriptions.length ? (
            <ul className="grid gap-2 text-sm">
              {d.subscriptions.map((p, i) => (
                <li key={i} className="flex items-center gap-2 rounded-2xl bg-muted p-3">
                  <div className="min-w-0 flex-1"><p className="font-semibold">{PLAN[p.plan]} · {METHOD[p.method] ?? p.method}</p><p className="text-xs text-ink-2">{fmtDay(p.from)} ← {fmtDay(p.until)}{p.reference ? ` · ${p.reference}` : ""}</p></div>
                  <span className="font-display font-bold">{sar(N(p.amount))}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-3">للحين ما دفع</p>}
        </Panel>
        <Panel title="آخر نشاط">
          <ul className="grid gap-1.5 text-sm">
            {d.activity.map((a, i) => (
              <li key={i} className="flex justify-between gap-2"><span>{ACTION[a.action] ?? a.action} {ENTITY[a.entity] ?? a.entity}</span><span className="shrink-0 text-xs text-ink-3">{fmtDay(a.at)}</span></li>
            ))}
            {!d.activity.length ? <li className="text-ink-3">ما فيه نشاط</li> : null}
          </ul>
        </Panel>
      </div>
    </PlatformShell>
  );
}

export default function TenantPage(props: PageProps<"/platform/tenants/[id]">) {
  return <Suspense fallback={<PageSkeleton width="max-w-6xl" rows={5} />}><TenantDetail params={props.params} /></Suspense>;
}
