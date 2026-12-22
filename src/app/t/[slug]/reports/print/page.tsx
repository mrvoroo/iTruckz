import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PageSkeleton } from "@/components/kit";
import { Failed, sar, truckName } from "@/components/reports/parts";
import { statementLines } from "@/components/reports/money-views";
import { Heatmap, MENU_CLASS } from "@/components/reports/work-views";
import { PrintButton } from "@/components/reports/print-button";
import type { Cash, Heat, Menu, Profit, StaffRow, Trucks } from "@/components/reports/types";
import { EXPENSE_LABEL, PAYMENT_LABEL, riyadhTime } from "@/components/orders/labels";
import { cn } from "@/lib/utils";
import { reportCtx } from "@/lib/report-data";
import { dowOf, longDay, rangeLabel, versus } from "@/lib/reports";

export const metadata: Metadata = { title: "تقرير للطباعة" };

function Table({ title, head, rows }: { title: string; head: string[]; rows: (string | number | null)[][] }) {
  if (!rows.length) return null;
  return (
    <section>
      <h2 className="mb-1.5 break-after-avoid font-display text-lg font-bold">{title}</h2>
      <div role="region" aria-label={title} tabIndex={0} className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse text-sm">
          <thead><tr>{head.map((h) => <th key={h} scope="col" className="border-b-2 border-ink/30 px-2 py-1.5 text-start font-bold">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="break-inside-avoid">{r.map((c, j) => <td key={j} className={cn("border-b border-line px-2 py-1.5", typeof c === "number" ? "whitespace-nowrap" : j === 0 && "min-w-28")}>{typeof c === "number" ? <span className="num">{sar(c)}</span> : c ?? "—"}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}

async function Print({ params, searchParams }: PageProps<"/t/[slug]/reports/print">) {
  const { slug } = await params;
  const ctx = await reportCtx(slug, await searchParams), range = { p_from: ctx.range.from, p_to: ctx.range.to };
  const [p, c, s, m, h, t] = await Promise.all([
    ctx.rpc<Profit>("profit_report"), ctx.rpc<Cash>("cash_flow_report"), ctx.rpc<{ staff: StaffRow[] }>("staff_report"), ctx.rpc<Menu>("menu_report"), ctx.rpc<Heat>("heatmap_report"),
    ctx.trucks.length > 1 && !ctx.truck ? ctx.rpc<Trucks>("trucks_report", range) : null,
  ]);
  return (
    <main className="mx-auto grid max-w-3xl grid-cols-1 gap-7 bg-card p-5 text-ink print:max-w-none print:gap-5 print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={ctx.link()} className="inline-flex min-h-12 items-center gap-1 pe-3 text-sm font-semibold text-sky-700"><ChevronRight aria-hidden className="size-4" /> التقارير</Link>
        <PrintButton />
      </div>
      <header className="border-b-4 border-sky-700 pb-3">
        <h1 className="font-display text-3xl font-bold">{ctx.m.tenant.name}</h1>
        <p className="mt-1 text-ink-2">تقرير {rangeLabel(ctx.range)} · {truckName(ctx)}</p>
        <p className="text-sm text-ink-3">انطبع <PrintedAt /></p>
      </header>
      {!p || !c || !s || !m || !h ? <Failed /> : (
        <>
          <Table title="من المبيعات إلى الصافي" head={["البند", "ر.س", versus(p.previous.from, p.previous.to, p.partial)]} rows={statementLines(p).map((l) => [l.label, l.value, l.before ?? null])} />
          <Table title="كيف دفعوا" head={["الطريقة", "ر.س"]} rows={(["cash", "card", "transfer"] as const).map((k) => [PAYMENT_LABEL[k], p.by_method[k] ?? 0])} />
          <Table title="المصاريف" head={["النوع", "ر.س"]} rows={Object.entries(p.expenses_by).map(([k, v]) => [EXPENSE_LABEL[k] ?? k, v])} />
          <Table title="الكاش" head={["البند", "ر.س"]} rows={[["أول الفترة", c.opening], ["كاش بداية أول وردية", c.first_float], ["بيع كاش", c.sales], ["رجع للعملاء", c.refunds], ["تصحيح طريقة الدفع", c.corrections], ["بيع بين ورديتين", c.carried], ["انضاف للدرج", c.added], ["مصاريف من الدرج", c.expenses], ["استلمته الإدارة", c.handovers], ["فرق كاش البداية", c.opening_gaps], ["فروقات التقفيل", c.differences], ["حركة ما لها تفسير", c.unexplained], ["آخر الفترة", c.closing]]} />
          <Table title="التحويلات البنكية" head={["الحساب", "الطلبات", "ر.س"]} rows={c.banks.map((b) => [`${b.label}${b.account ? ` (آخره ${b.account})` : ""}`, b.count, b.total])} />
          <Table title="الورديات" head={["التقفيل", "الموظف", "العربة", "المفروض", "المعدود", "الفرق", "الشبكة", "الجهاز", "فرق الشبكة"]} rows={c.shifts.map((x) => [riyadhTime(x.closed_at), x.staff, x.truck, x.expected, x.counted, x.difference, x.card, x.card_counted ?? "—", x.card_difference ?? "—"])} />
          <Table title="الموظفين" head={["الاسم", "المبيعات", "الطلبات", "العجز", "الإلغاء", "المرتجع", "الخصم"]} rows={s.staff.map((x) => [x.name, x.sales, x.orders, x.shortage, x.cancelled, x.refunds, x.discounts])} />
          {t ? <Table title="العربات" head={["العربة", "المبيعات", "الطلبات", "نصيبها من العامة", "الصافي"]} rows={t.trucks.map((x) => [x.name, x.revenue, x.orders, x.shared, x.net])} /> : null}
          <Table title="الأصناف" head={["الصنف", "الكمية", "المبيعات", "الربح", "الحكم"]} rows={m.products.map((x) => [x.name, x.qty, x.revenue, x.class === "no_cost" ? null : x.profit, MENU_CLASS[x.class].title])} />
          {h.cells.length ? <section className="break-inside-avoid"><h2 className="mb-1.5 font-display text-lg font-bold">أقوى الأوقات</h2><Heatmap cells={h.cells} /></section> : null}
          {p.days.length > 1 ? <Table title="كل يوم" head={["اليوم", "الطلبات", "المبيعات", "الصافي"]} rows={p.days.map((d) => [`${dowOf(d.day)} ${longDay(d.day)}`, d.orders, d.revenue, d.net])} /> : null}
        </>
      )}
    </main>
  );
}
const PrintedAt = () => riyadhTime(new Date().toISOString());

export default function Page(props: PageProps<"/t/[slug]/reports/print">) {
  return <Suspense fallback={<PageSkeleton width="max-w-3xl" rows={5} />}><Print {...props} /></Suspense>;
}
