import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ClipboardList, X } from "lucide-react";
import { Badge, EmptyState, listCard, PageSkeleton } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Failed, ReportShell, sar } from "@/components/reports/parts";
import type { Behind } from "@/components/reports/types";
import { PAYMENT_LABEL, STATUS_LABEL, riyadhTime } from "@/components/orders/labels";
import { supabaseServer } from "@/lib/supabase/server";
import { reportCtx } from "@/lib/report-data";
import { DOW, hourShort, METRIC_TITLE, isCalendar, parseFilter } from "@/lib/reports";
import type { PaymentMethod } from "@/lib/validation";

export const metadata: Metadata = { title: "الطلبات ورا الرقم" };
const PAGE = 50;
const COUNT_ONLY = ["orders", "slow", "cancelled", "no_invoice"];

// الطلبات اللي عملت رقم في التقارير. مجموعها = الرقم اللي اتداس عليه
async function Behinds({ params, searchParams }: PageProps<"/t/[slug]/reports/orders">) {
  const { slug } = await params, sp = await searchParams;
  const filter = parseFilter(sp), ctx = await reportCtx(slug, sp, isCalendar(filter)), metric = filter.metric ?? "revenue";
  const page = Math.min(2000, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const [r, tags] = await Promise.all([
    ctx.rpc<Behind>("report_orders", { p_from: ctx.range.from, p_to: ctx.range.to, p_truck: ctx.truck, p_filter: filter, p_limit: PAGE, p_offset: (page - 1) * PAGE }),
    names(filter),
  ]);
  const more = (n: number) => ctx.link("orders", { ...filter, page: n > 1 ? n : null });
  return (
    <ReportShell ctx={ctx} view="orders" keep={filter} title={METRIC_TITLE[metric]}>
      {Object.keys(filter).some((k) => k !== "metric") ? (
        <p className="flex flex-wrap items-center gap-2">
          {tags.map((t) => <Badge key={t}>{t}</Badge>)}
          <Link href={ctx.orders(metric)} className="inline-flex min-h-12 items-center gap-1 px-2 text-sm font-semibold text-sky-700"><X aria-hidden className="size-4" /> شيل التصفية</Link>
        </p>
      ) : null}
      {!r ? <Failed /> : r.count === 0 ? <EmptyState icon={ClipboardList} title="ما فيه طلبات" text="ما لقينا شي بهذي التصفية في الفترة." /> : (
        <>
          <p className="px-1 text-ink-3"><b className="num font-display text-2xl text-ink">{sar(r.count)}</b> طلب{metric !== "slow" ? <> · المجموع <b className="num font-display text-2xl text-ink">{sar(r.total)}</b> ر.س</> : " · الأبطأ أول"}</p>
          <ul className={listCard}>
            {r.rows.map((o) => (
              <li key={o.id} className="grid gap-1 px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <b className="font-display text-lg">طلب <span className="num">{o.number}</span></b>
                  <b className="shrink-0 font-display text-lg">{metric === "slow" ? <><span className="num">{o.minutes}</span> دقيقة</> : <><span className="num">{sar(o.amount)}</span> <small className="font-normal text-ink-3">ر.س</small></>}</b>
                </div>
                <p className="text-sm text-ink-2">{o.items}</p>
                <p className="text-sm text-ink-3">
                  {riyadhTime(o.at)} · {o.staff}{ctx.trucks.length > 1 ? ` · ${o.truck}` : ""}{o.plate || o.car ? ` · ${[o.plate, o.car].filter(Boolean).join(" · ")}` : ""}
                  {o.methods?.length ? ` · ${o.methods.map((m) => PAYMENT_LABEL[m as PaymentMethod] ?? m).join(" + ")}` : ""}
                  {!COUNT_ONLY.includes(metric) && o.amount !== o.total ? <> · الطلب كله <span className="num">{sar(o.total)}</span></> : null}
                </p>
                {o.status === "cancelled" || o.payment_status !== "paid" || o.reason ? (
                  <p className="flex flex-wrap items-center gap-1.5">
                    {o.status === "cancelled" ? <Badge tone="bad">{STATUS_LABEL.cancelled}</Badge> : null}
                    {o.payment_status === "refunded" ? <Badge tone="warn">رجعت فلوسه</Badge> : o.payment_status !== "paid" && o.status !== "cancelled" ? <Badge tone="warn">ما اندفع</Badge> : null}
                    {o.reason ? <span className="text-sm text-ink-2">السبب: {o.reason}</span> : null}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
          {r.count > PAGE ? (
            <nav aria-label="الصفحات" className="flex items-center justify-between gap-3">
              {page > 1 ? <Button asChild variant="outline"><Link href={more(page - 1)}>اللي قبل</Link></Button> : <span />}
              <span className="text-sm text-ink-3">صفحة <span className="num">{page}</span> من <span className="num">{Math.ceil(r.count / PAGE)}</span></span>
              {page * PAGE < r.count ? <Button asChild variant="outline"><Link href={more(page + 1)}>اللي بعد</Link></Button> : <span />}
            </nav>
          ) : null}
        </>
      )}
    </ReportShell>
  );
}

/** أسماء التصفية بكلام: الموظف والصنف والعميل من الداتابيز (RLS بتحرس) */
async function names(f: Record<string, string>): Promise<string[]> {
  const db = await supabaseServer();
  const one = async (table: string, cols: string, key: string, id?: string) => (id ? (await db.from(table).select(cols).eq(key, id).maybeSingle()).data as Record<string, string | null> | null : null);
  const [staff, product, customer, bank] = await Promise.all([
    one("memberships", "display_name", "user_id", f.staff), one("products", "name", "id", f.product), one("customers", "plate, car_type", "id", f.customer),
    one("bank_accounts", "label", "id", f.bank === "none" ? undefined : f.bank),
  ]);
  return [
    f.method && PAYMENT_LABEL[f.method as PaymentMethod], f.bank && (bank?.label ?? "من غير حساب"), f.staff && (staff?.display_name ?? "موظف"), f.product && (product?.name ?? "صنف"),
    f.customer && ([customer?.plate, customer?.car_type].filter(Boolean).join(" · ") || "عميل"), f.dow && DOW[+f.dow], f.hour && `الساعة ${hourShort(+f.hour)}`,
    f.seg && { new: "أول مرة يجون", returning: "عملاء راجعين", unknown: "من غير لوحة" }[f.seg], f.metric === "vat" && f.calendar && "بتاريخ التقويم مثل الإقرار",
  ].filter((x): x is string => Boolean(x));
}

export default function Page(props: PageProps<"/t/[slug]/reports/orders">) {
  return <Suspense fallback={<PageSkeleton width="max-w-3xl" rows={5} />}><Behinds {...props} /></Suspense>;
}
