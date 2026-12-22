import Link from "next/link";
import { CircleAlert, CircleCheck, Info, Landmark, Truck as TruckIcon, Wallet } from "lucide-react";
import { Badge, Card, EmptyState, listCard, Notice } from "@/components/kit";
import { BarChart } from "@/components/accounts/bar-chart";
import { EXPENSE_LABEL, PAYMENT_LABEL, riyadhTime } from "@/components/orders/labels";
import { dowOf, longDay, monthName, nOrders, plural, quarters, reportQuery, shortDay, versus } from "@/lib/reports";
import { NoCost } from "@/components/stock/no-cost";
import type { ReportCtx } from "@/lib/report-data";
import type { Cash, Profit, Trucks, Vat } from "./types";
import { Chips, Delta, Failed, HALF, Ranked, sar, Section, Statement, Tile } from "./parts";

/** أعمدة الأيام. فترة طويلة: التواريخ تحت كل كذا يوم بس */
export function DaysChart({ days, field = "revenue" }: { days: Profit["days"]; field?: "revenue" | "net" }) {
  return (
    <BarChart peak title={field === "net" ? "الصافي كل يوم" : "المبيعات كل يوم"} labelEvery={Math.max(1, Math.ceil(days.length / 7))}
      bars={days.map((d) => ({ key: d.day, label: days.length <= 7 ? dowOf(d.day) : shortDay(d.day), value: d[field], tip: `${sar(d[field])} ر.س` }))} />
  );
}

export function statementLines(p: Profit, ctx?: ReportCtx) {
  const b = p.previous, to = (metric: string) => ctx?.orders(metric);
  return [
    { label: "المبيعات قبل الخصم", value: p.gross, before: b.gross },
    { label: "الخصومات", value: -p.discounts, before: -b.discounts, href: to("discounts") },
    { label: "فلوس رجعت للعملاء", value: -p.refunds, before: -b.refunds, href: to("refunds") },
    { label: "المبيعات", value: p.revenue, before: b.revenue, href: to("revenue"), total: true, note: "اللي دخل فعلاً" },
    { label: "ضريبة القيمة المضافة", value: -p.vat, before: -b.vat, href: to("vat"), note: "أمانة عندك للهيئة، مو ربح" },
    { label: "تكلفة البضاعة", value: -p.cost, before: -b.cost, href: to("cost") },
    { label: "الهدر", value: -p.waste, before: -b.waste, href: to("waste"), note: "طلبات تجهّزت وما اندفعت" },
    { label: "المصاريف", value: -p.expenses, before: -b.expenses, href: ctx && `${ctx.base}/expenses` },
    { label: "الصافي لك", value: p.net, before: b.net, total: true },
  ];
}

export async function ProfitView({ ctx }: { ctx: ReportCtx }) {
  const p = await ctx.rpc<Profit>("profit_report");
  if (!p) return <Failed />;
  const vs = versus(p.previous.from, p.previous.to, p.partial);
  const spent = Object.entries(p.expenses_by).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Tile label="الصافي" value={sar(p.net)} tone={p.net < 0 ? "bad" : undefined} />
        <Tile label="من كل 100 ريال" value={p.margin_pct === null ? "—" : sar(p.margin_pct)} unit={p.margin_pct === null ? "" : "ربح"} />
        <Tile label="الطلبات" value={sar(p.orders)} unit="" href={ctx.orders("orders")} />
        <Tile label="متوسط الطلب" value={p.avg_order === null ? "—" : sar(p.avg_order)} unit={p.avg_order === null ? "" : "ر.س"} />
      </div>
      <Section title="من المبيعات إلى الصافي" hint="اضغط أي سطر وشوف الطلبات اللي وراه">
        <Delta change={p.change.net} vs={`صافي ${vs}`} />
        <Statement lines={statementLines(p, ctx)} compare={vs} />
        {p.cost === 0 && p.revenue > 0 && !p.stock_no_cost.length ? <Notice tone="warn" icon={Info}>ما سجّلت تكلفة الأصناف، فالصافي أعلى من الحقيقة. <Link className="underline underline-offset-4" href={`${ctx.base}/menu`}>سجّلها من المنيو</Link></Notice> : null}
        {p.stock_bought > 0 ? <Notice tone="info" icon={Info}>اشتريت بضاعة بـ <span className="num">{sar(p.stock_bought)}</span> ر.س. ما خصمناها من الصافي، لأن تكلفتها تنخصم لما تنباع. <Link className="underline underline-offset-4" href={`${ctx.base}/stock`}>شوف البضاعة</Link></Notice> : null}
        <NoCost names={p.stock_no_cost} base={ctx.base} />
        {ctx.truck && p.general_expenses > 0 ? <Notice tone="info" icon={Info}>فيه مصاريف عامة <span className="num">{sar(p.general_expenses)}</span> ر.س لكل العربات، مو محسوبة على هذي العربة. تلقاها موزّعة في «أي عربة أحسن؟»</Notice> : null}
      </Section>
      {p.days.length > 1 ? <Section title="كل يوم"><DaysChart days={p.days} /></Section> : null}
      {spent.length ? (
        <Section title="وين راحت المصاريف"><Ranked unit="ر.س" rows={spent.map(([k, v]) => ({ key: k, name: EXPENSE_LABEL[k] ?? k, value: v }))} /></Section>
      ) : null}
      <Section title="كيف دفعوا">
        <Ranked unit="ر.س" rows={(["cash", "card", "transfer"] as const).filter((m) => p.by_method[m]).map((m) => ({ key: m, name: PAYMENT_LABEL[m], value: p.by_method[m] ?? 0, href: ctx.orders("revenue", { method: m }) }))} />
        {p.unpaid > 0 ? <Link href={ctx.orders("unpaid")} className="flex min-h-12 items-center"><Badge tone="warn"><CircleAlert aria-hidden className="size-3.5" /> ما اندفع للحين <span className="num">{sar(p.unpaid)}</span> ر.س</Badge></Link> : null}
      </Section>
    </>
  );
}

export async function CashView({ ctx }: { ctx: ReportCtx }) {
  const c = await ctx.rpc<Cash>("cash_flow_report");
  if (!c) return <Failed />;
  const live = ctx.range.to === ctx.today;
  // السطر اللي صفر ما يزحم الشاشة، إلا الأساسيات
  const lines = [
    { label: `كان في الدرج أول ${ctx.range.from === ctx.range.to ? "اليوم" : "الفترة"}`, value: c.opening, keep: true },
    { label: "كاش بداية أول وردية", value: c.first_float },
    { label: "بيع كاش", value: c.sales, keep: true },
    { label: "كاش رجع للعملاء", value: c.refunds },
    { label: "تصحيح طريقة الدفع", value: c.corrections },
    { label: c.carried < 0 ? "بيع دخل درج وردية بعدها" : "بيع قبلها دخل درجها", value: c.carried, note: "انباع بدون نت والوردية مقفولة" },
    { label: "كاش انضاف للدرج", value: c.added },
    { label: "مصاريف من الدرج", value: c.expenses, keep: true },
    { label: "استلمته الإدارة", value: c.handovers, note: "كاش سلّمه المندوب لك أو للمدير", keep: true },
    { label: "فرق كاش بداية الوردية", value: c.opening_gaps, note: "الوردية بدت بمبلغ غير اللي تركته اللي قبلها" },
    { label: c.differences < 0 ? "عجز عند التقفيل" : "زيادة عند التقفيل", value: c.differences, keep: true },
    { label: "حركة ما لها تفسير", value: c.unexplained },
    { label: live ? "المفروض في الدرج الحين" : "في الدرج آخر الفترة", value: c.closing, total: true, keep: true },
  ].filter((l) => l.keep || l.value !== 0);
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Tile label={live ? "في الدرج الحين" : "في الدرج آخرها"} value={sar(c.closing)} />
        <Tile label="كاش استلمته الإدارة" value={sar(Math.abs(c.handovers))} />
        <Tile label="شبكة" value={sar(c.card)} href={ctx.orders("revenue", { method: "card" })} />
        <Tile label="تحويل" value={sar(c.transfer)} href={ctx.orders("revenue", { method: "transfer" })} />
      </div>
      <Section title="حركة الكاش" hint="من أول رقم لآخر رقم، ريال بريال">
        <Statement lines={lines} />
        {c.outside !== 0 ? <Notice tone="warn" icon={CircleAlert}><span className="num">{sar(c.outside)}</span> ر.س كاش من غير وردية مفتوحة، فما دخلت في حساب الدرج.</Notice> : null}
        <Link href={ctx.orders("revenue", { method: "cash" })} className="inline-flex min-h-12 items-center font-semibold text-sky-700 underline-offset-4 hover:underline">شوف طلبات الكاش</Link>
      </Section>
      {c.drawers.length > 1 ? (
        <Section title="كل عربة وش في درجها">
          <Ranked unit="ر.س" rows={c.drawers.map((d) => ({ key: d.truck, name: d.truck, value: d.cash, sub: d.open ? `وردية مفتوحة${d.staff ? ` مع ${d.staff}` : ""}` : "الوردية مقفولة" }))} />
        </Section>
      ) : null}
      <Section title="التحويلات البنكية" hint="افتح كشف حسابك وقارن المجموع. لو مختلف، اضغط الحساب وراجع طلباته">
        {c.banks.length ? (
          <Ranked unit="ر.س" rows={c.banks.map((b) => ({ key: b.id ?? "none", name: b.id ? b.label : "تحويل ما تحدد له حساب", value: b.total, href: ctx.orders("revenue", { method: "transfer", bank: b.id ?? "none" }),
            sub: <>{b.account ? <>آخره <span className="num">{b.account}</span> · </> : null}{nOrders(b.count)}</> }))} />
        ) : <EmptyState icon={Landmark} title="ما فيه تحويلات" text="أي تحويل يتسجّل يطلع هنا تحت حسابه." />}
      </Section>
      {c.received.length ? <Section title="مين استلم الكاش"><Ranked unit="ر.س" rows={c.received.map((r) => ({ key: r.name, name: r.name, value: r.total, sub: plural(r.count, "تسليمة وحدة", "تسليمتين", "تسليمات", "تسليمة") }))} /></Section> : null}
      <section className={`grid gap-3 ${HALF}`}>
        <h2 className="px-1 font-display text-lg font-bold">الورديات اللي تقفّلت</h2>
        {c.shifts.length ? (
          <ul className={listCard}>
            {c.shifts.map((s) => (
              <li key={s.id} className="grid gap-1 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b className="font-display">{s.staff}{ctx.trucks.length > 1 ? <span className="font-body font-normal text-ink-3"> · {s.truck}</span> : null}</b>
                  <DifferenceBadge value={s.difference} />
                </div>
                <p className="text-sm text-ink-3">{riyadhTime(s.closed_at)} · المفروض <span className="num">{sar(s.expected)}</span> · المعدود <span className="num">{sar(s.counted)}</span>{s.closed_by !== s.staff ? ` · قفّلها ${s.closed_by}` : ""}</p>
                {s.card_counted !== null || Number(s.card) ? (
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-ink-3">الشبكة المسجّلة <span className="num">{sar(s.card)}</span> · {s.card_counted === null ? "إجمالي الجهاز ما انكتب" : <>الجهاز <span className="num">{sar(s.card_counted)}</span></>}
                    {Number(s.card_difference) ? <DifferenceBadge value={s.card_difference!} /> : null}</p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={Wallet} title="ما فيه وردية تقفّلت" text="لما تتقفل وردية يطلع هنا المفروض والمعدود والفرق." />}
      </section>
    </>
  );
}

export function DifferenceBadge({ value }: { value: number }) {
  if (value === 0) return <Badge tone="good"><CircleCheck aria-hidden className="size-3.5" /> مضبوط</Badge>;
  return <Badge tone={value < 0 ? "bad" : "warn"}><CircleAlert aria-hidden className="size-3.5" /> {value < 0 ? "ناقص" : "زايد"} <span className="num">{sar(Math.abs(value))}</span> ر.س</Badge>;
}

export async function TrucksView({ ctx }: { ctx: ReportCtx }) {
  const r = await ctx.rpc<Trucks>("trucks_report", { p_from: ctx.range.from, p_to: ctx.range.to });
  if (!r) return <Failed />;
  if (!r.trucks.length) return <EmptyState icon={TruckIcon} title="ما فيه عربات" />;
  const rows = [...r.trucks].sort((a, b) => b.net - a.net);
  return (
    <>
      {rows.length === 1 ? <Notice tone="info" icon={Info}>عندك عربة وحدة. لما تضيف الثانية تقدر تقارن بينهم هنا.</Notice> : null}
      {r.general_expenses > 0 ? <p className="px-1 text-sm text-ink-3">المصاريف العامة <span className="num">{sar(r.general_expenses)}</span> ر.س موزّعة على العربات بحسب مبيعاتها.</p> : null}
      {rows.map((t, i) => (
        <Card key={t.id} className={`grid gap-3 ${HALF}`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold">{t.name}</h2>
            {i === 0 && rows.length > 1 && t.net > 0 ? <Badge tone="good">الأربح</Badge> : null}
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="num font-display text-4xl font-bold leading-none">{sar(t.net)}</span><span className="text-ink-3">ر.س صافي</span>
          </div>
          <dl className="grid grid-cols-2 gap-x-5 text-sm sm:grid-cols-3">
            {([["المبيعات", t.revenue], ["الطلبات", t.orders], ["في اليوم", t.per_day], ["متوسط الطلب", t.avg_order], ["الضريبة", t.vat], ["التكلفة", t.cost], ["الهدر", t.waste], ["مصاريفها", t.expenses], ["من العامة", t.shared]] as const).map(([k, v]) => (
              <div key={k} className="flex min-h-9 items-center justify-between gap-2 border-t border-line">
                <dt className="text-ink-3">{k}</dt>
                <dd className="font-semibold"><span className="num">{v === null ? "—" : sar(v)}</span></dd>
              </div>
            ))}
          </dl>
          <Link href={`${ctx.base}/reports/profit?${reportQuery(ctx.range, t.id)}`} className="inline-flex min-h-12 items-center font-semibold text-sky-700">تفاصيل أرباحها</Link>
        </Card>
      ))}
    </>
  );
}

export async function VatView({ ctx }: { ctx: ReportCtx }) {
  const v = await ctx.rpc<Vat>("vat_report", { p_from: ctx.range.from, p_to: ctx.range.to });
  const open = ctx.range.to === ctx.today;
  return (
    <>
      <Chips label="الربع" items={quarters(ctx.today).map((q) => ({ key: q.key, label: q.label, on: q.from === ctx.range.from, href: `${ctx.base}/reports/vat?q=${q.key}` }))} />
      {!v ? <Failed /> : (
        <>
          {!v.registered ? <Notice tone="info" icon={Info}>ما سجّلت رقم ضريبي، فطلباتك من غير ضريبة. لو سجّلت في الهيئة <Link className="underline underline-offset-4" href={`${ctx.base}/settings`}>أضف الرقم من هنا</Link>.</Notice> : null}
          {v.no_invoice > 0 ? <Link href={ctx.orders("no_invoice")}><Notice tone="warn" icon={CircleAlert}>{nOrders(v.no_invoice)} عليها ضريبة من غير فاتورة. اضغط وشوفها.</Notice></Link> : null}
          <Section title="أرقام الإقرار" hint={`${longDay(ctx.range.from)} – ${longDay(ctx.range.to)}${open ? " · الربع ما خلص للحين" : ""}`}>
            <Statement lines={[
              { label: "مبيعات خاضعة للضريبة", value: v.taxable, note: "من غير الضريبة" },
              { label: "مرتجعات", value: -v.refunds, note: "من غير الضريبة" },
              { label: "صافي المبيعات الخاضعة", value: v.net_taxable, total: true },
              { label: "ضريبة المبيعات", value: v.sales_vat },
              { label: "ضريبة المرتجعات", value: -v.refunds_vat },
              { label: "الضريبة على مبيعاتك", value: v.vat, total: true, href: ctx.orders("vat", { calendar: 1 }) },
              ...(v.untaxed !== 0 ? [{ label: "مبيعات من غير ضريبة", value: v.untaxed }] : []),
            ]} />
            <p className="px-1 text-sm text-ink-3">محسوبة بتاريخ التقويم مثل الإقرار (اليوم يبدأ 12 بالليل)، فممكن تفرق شوي عن تقرير الأرباح اللي يمشي على يوم شغلك.</p>
            <Notice tone="info" icon={Info}>ضريبة مشترياتك (المدخلات) مو محسوبة هنا. خلّها مع محاسبك قبل ما تقدّم الإقرار.</Notice>
          </Section>
          {v.months.length ? <Section title="كل شهر"><Ranked unit="ر.س ضريبة" rows={v.months.map((m) => ({ key: m.month, name: monthName(m.month), value: m.vat, sub: <>على <span className="num">{sar(m.taxable)}</span> ر.س مبيعات</> }))} /></Section> : null}
        </>
      )}
    </>
  );
}
