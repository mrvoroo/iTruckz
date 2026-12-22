import Link from "next/link";
import { ChefHat, CircleAlert, Clock, Info, MessageCircle, Sparkles, Star, TrendingDown, TriangleAlert, UserRound, Users, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { Avatar, Badge, Card, EmptyState, listCard, Notice } from "@/components/kit";
import { BarChart } from "@/components/accounts/bar-chart";
import { ROLE_LABEL } from "@/components/orders/labels";
import { cn } from "@/lib/utils";
import { DOW, hourShort, nCustomers, nDays, nOrders, waNumber } from "@/lib/reports";
import type { ReportCtx } from "@/lib/report-data";
import type { Customers, Heat, Kitchen, Menu, MenuClass, StaffRow, Stock } from "./types";
import { Failed, HALF, Ranked, sar, Section, Tile } from "./parts";

const FLAG: Record<StaffRow["flags"][number], string> = { shortage: "عجز يتكرر", cancels: "إلغاء كثير", discounts: "خصومات كثيرة" };

export async function StaffView({ ctx }: { ctx: ReportCtx }) {
  const [r, stock] = await Promise.all([ctx.rpc<{ staff: StaffRow[] }>("staff_report"), ctx.rpc<Stock>("stock_report")]);
  if (!r) return <Failed />;
  if (!r.staff.length && !stock?.items.length) return <EmptyState icon={Users} title="ما فيه شغل في هذي الفترة" text="جرّب فترة أطول." />;
  const rows = [...r.staff].sort((a, b) => b.flags.length - a.flags.length || b.sales - a.sales);
  return (
    <>
      <Notice tone="info" icon={Info}>هذي أرقام تساعدك تسأل، مو اتهام. اضغط أي رقم وشوف الطلبات نفسها.</Notice>
      {rows.map((s) => {
        const q = s.uid ? { staff: s.uid } : null;
        const goods = stock?.staff.find((x) => x.uid === s.uid && x.uid !== null);
        const facts: { label: string; value: number; money?: boolean; bad?: boolean; href?: string; extra?: number }[] = [
          { label: `عجز في ${s.short_shifts} من ${s.shifts} وردية`, value: Math.abs(s.shortage), money: true, bad: s.shortage < 0 },
          { label: "زيادة", value: s.overage, money: true },
          { label: "إلغاء", value: s.cancelled, extra: s.cancelled_total, href: q ? ctx.orders("cancelled", q) : undefined },
          { label: "مرتجع", value: s.refund_count, extra: s.refunds, href: q ? ctx.orders("refunds", q) : undefined },
          { label: "خصم", value: s.discounts, money: true, href: q ? ctx.orders("discounts", q) : undefined },
          { label: "غيّر طريقة الدفع", value: s.corrections, href: q ? ctx.orders("corrections", q) : undefined },
          { label: "شال أصناف بعد الإرسال", value: s.removed },
          { label: "بضاعة ناقصة في ورديته، حوالي", value: goods?.value ?? 0, money: true, bad: true },
          { label: "حبة سجّلها تالفة", value: goods?.waste ?? 0 },
        ];
        return (
          <Card key={s.uid ?? "none"} className={cn("grid gap-3", HALF)}>
            <div className="flex items-center gap-3">
              <Avatar name={s.name} />
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-display text-lg font-bold">{s.name}</h2>
                <p className="text-sm text-ink-3">{s.role ? ROLE_LABEL[s.role] ?? s.role : "ما ندري مين سجّلها"}{s.uid && !s.active ? " · موقوف" : ""}</p>
              </div>
              {s.flags.length || goods?.waste_flag ? <span className="flex flex-wrap justify-end gap-1">{goods?.waste_flag ? <Badge tone="bad"><TriangleAlert aria-hidden className="size-3.5" /> تلف كثير</Badge> : null}{s.flags.map((f) => <Badge key={f} tone="bad"><TriangleAlert aria-hidden className="size-3.5" /> {FLAG[f]}</Badge>)}</span> : null}
            </div>
            <LinkIf href={q && s.sales !== 0 ? ctx.orders("revenue", q) : undefined} className="flex min-h-12 flex-wrap items-baseline gap-x-2 rounded-lg">
              <span className="num font-display text-3xl font-bold">{sar(s.sales)}</span><span className="text-ink-3">ر.س مبيعات · {nOrders(s.orders)}{s.avg_order !== null ? <> · متوسط <span className="num">{sar(s.avg_order)}</span></> : null}</span>
            </LinkIf>
            {facts.some((f) => f.value > 0) ? (
              <ul className="grid gap-x-5 sm:grid-cols-2">
                {facts.filter((f) => f.value > 0).map((f) => (
                  <li key={f.label} className="border-t border-line">
                    <LinkIf href={f.href} className="flex min-h-12 items-center justify-between gap-3">
                      <span className="text-ink-2">{f.label}</span>
                      <span className={cn("font-semibold", f.bad && "text-bad")}><span className="num">{sar(f.value)}</span>{f.money ? " ر.س" : ""}{f.extra ? <span className="font-normal text-ink-3"> (<span className="num">{sar(f.extra)}</span> ر.س)</span> : null}</span>
                    </LinkIf>
                  </li>
                ))}
              </ul>
            ) : <p className="border-t border-line pt-3 text-sm text-ink-3">ما عنده عجز ولا إلغاء ولا خصم في هذي الفترة.</p>}
          </Card>
        );
      })}
      {stock?.items.length ? <StockSection stock={stock} base={ctx.base} /> : null}
    </>
  );
}

/** الناقص تقدير بأقل سعر بيع، ومو داخل في الصافي */
function StockSection({ stock, base }: { stock: NonNullable<Stock>; base: string }) {
  const shared = stock.staff.find((s) => s.uid === null);
  return (
    <Section title="البضاعة" hint="كم انباع، وكم تلف، وكم ناقص في العدّ">
      <ul className="divide-y divide-line">
        {stock.items.map((i) => (
          <li key={i.id} className="flex min-h-16 items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="font-semibold leading-snug">{i.name}</p>
              <p className="text-sm text-ink-3">انباع <span className="num">{sar(i.sold)}</span>{i.waste + i.waste_orders ? <> · تلف <span className="num">{sar(i.waste + i.waste_orders)}</span></> : null}{i.extra ? <> · زايد <span className="num">{sar(i.extra)}</span></> : null}</p>
            </div>
            {i.short ? (
              <span className="shrink-0 text-end">
                <b className="block font-display text-lg leading-tight text-bad">ناقص <span className="num">{sar(i.short)}</span></b>
                {i.value ? <span className="text-sm text-ink-3">حوالي <span className="num">{sar(i.value)}</span> ر.س</span> : null}
              </span>
            ) : <Badge tone="good">مضبوط</Badge>}
          </li>
        ))}
      </ul>
      {shared && shared.short > 0 ? <p className="text-sm text-ink-3"><span className="num">{sar(shared.short)}</span> حبة من الناقص بين أكثر من موظف، فما كتبناها على واحد. لو كل وردية تعدّ، يبان مين.</p> : null}
      <p className="text-sm text-ink-3">القيمة تقديرية وما انخصمت من صافي الربح.</p>
      <Link href={`${base}/stock`} className="inline-flex min-h-12 items-center font-semibold text-sky-700 underline-offset-4 hover:underline">افتح البضاعة</Link>
    </Section>
  );
}

function LinkIf({ href, className, children }: { href?: string; className?: string; children: React.ReactNode }) {
  return href ? <Link href={href} className={cn(className, "text-sky-900 underline-offset-4 hover:underline")}>{children}</Link> : <div className={className}>{children}</div>;
}

export const MENU_CLASS: Record<MenuClass, { title: string; todo: string; icon: LucideIcon; tone: "good" | "warn" | "bad" | "info" | "muted" }> = {
  star: { title: "نجوم المنيو", todo: "يطلبونه ويكسّبك. لا يخلص عندك أبداً.", icon: Star, tone: "good" },
  thin: { title: "يبيع ومكسبه قليل", todo: "ارفع سعره شوي أو قلّل تكلفته.", icon: TrendingDown, tone: "warn" },
  hidden: { title: "مكسبه حلو ومحد يطلبه", todo: "حطّه فوق في المنيو وخلّ المندوب يقترحه.", icon: Sparkles, tone: "info" },
  dog: { title: "فكّر تشيله", todo: "ما ينطلب، ومكسبه قليل.", icon: CircleAlert, tone: "bad" },
  no_cost: { title: "سجّل تكلفته", todo: "من غير التكلفة ما نعرف كم تكسب منه.", icon: Info, tone: "warn" },
  new: { title: "جديد", todo: "خلّه شوي قبل ما نحكم عليه.", icon: Clock, tone: "muted" },
  early: { title: "بدري نحكم", todo: "نحتاج مبيعات أكثر عشان الحكم يكون عادل. جرّب فترة أطول.", icon: Clock, tone: "muted" },
};

export async function MenuView({ ctx }: { ctx: ReportCtx }) {
  const r = await ctx.rpc<Menu>("menu_report");
  if (!r) return <Failed />;
  if (!r.products.length) return <EmptyState icon={UtensilsCrossed} title="ما فيه مبيعات في هذي الفترة" text="جرّب فترة أطول." />;
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        <Tile label="حبة انباعت" value={sar(r.sold)} unit="" />
        <Tile label="ربح الأصناف" value={sar(r.profit)} hint="بعد الضريبة والتكلفة، قبل المصاريف" />
      </div>
      {(Object.keys(MENU_CLASS) as MenuClass[]).map((k) => {
        const rows = r.products.filter((p) => p.class === k), c = MENU_CLASS[k];
        if (!rows.length) return null;
        return (
          <section key={k} className={cn("grid gap-2.5", HALF)}>
            <div className="flex items-start gap-2.5 px-1 pt-1">
              <Badge tone={c.tone} className="mt-0.5 size-9 shrink-0 justify-center px-0"><c.icon aria-hidden className="size-4.5" /></Badge>
              <div><h2 className="font-display text-lg font-bold">{c.title}</h2><p className="text-sm text-ink-3">{c.todo}</p></div>
            </div>
            <ul className={listCard}>
              {rows.map((p) => (
                <li key={p.id ?? p.name}>
                  <LinkIf href={p.id && p.qty > 0 ? ctx.orders("product", { product: p.id }) : undefined} className="grid min-h-16 grid-cols-[1fr_auto] items-center gap-x-3 px-4 py-2.5 text-ink no-underline hover:bg-sky-50">
                    <b className="truncate font-semibold">{p.name}</b>
                    <span className="text-end font-display font-bold">{k === "no_cost" ? <span className="text-sm text-warn">؟</span> : <><span className="num">{sar(p.profit)}</span> <small className="font-normal text-ink-3">ربح</small></>}</span>
                    <span className="text-sm text-ink-3"><span className="num">{sar(p.qty)}</span> حبة · مبيعات <span className="num">{sar(p.revenue)}</span></span>
                    <span className="text-end text-sm text-ink-3">{k !== "no_cost" && p.unit_profit !== null ? <>الحبة <span className="num">{sar(p.unit_profit)}</span>{p.margin_pct !== null ? <> · <span className="num">{p.margin_pct}%</span></> : null}</> : null}</span>
                  </LinkIf>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {r.options.length ? <Section title="الإضافات" hint="وش يزيدون على الطلب"><Ranked unit="ر.س" rows={r.options.map((o) => ({ key: o.name, name: o.name, value: o.revenue, sub: <><span className="num">{o.qty}</span> مرة · ربح <span className="num">{sar(o.profit)}</span></> }))} /></Section> : null}
      {r.other.revenue !== 0 ? <p className="px-1 text-sm text-ink-3">غير محدد: <span className="num">{sar(r.other.revenue)}</span> ر.س مبيعات ما انربطت بصنف.</p> : null}
    </>
  );
}

const STEPS = ["bg-[#e0f2fe] text-[#0c4a6e]", "bg-[#bae6fd] text-[#0c4a6e]", "bg-[#7dd3fc] text-[#08202f]", "bg-[#0369a1] text-white", "bg-[#0c4a6e] text-white"];

export function Heatmap({ cells, link }: { cells: Heat["cells"]; link?: (dow: number, hour: number) => string }) {
  // الصفوف من أول ساعة فيها شغل بعد 6 الصبح، عشان سهرة الليل تطلع ورا بعض
  const hours = [...new Set(cells.map((c) => c.hour))].sort((a, b) => ((a + 18) % 24) - ((b + 18) % 24));
  const max = Math.max(1, ...cells.map((c) => c.revenue)), big = max >= 1000;
  const at = new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c]));
  return (
    <div className="grid gap-2">
      {/* المدى كله بلون واحد من الفاتح للغامق، والرقم مكتوب في كل خانة */}
      <table className="w-full table-fixed [print-color-adjust:exact] border-separate border-spacing-0.5 text-center text-xs">
        <caption className="sr-only">المبيعات لكل يوم وساعة</caption>
        <thead><tr><td className="w-9" />{DOW.map((d) => <th key={d} scope="col" className="pb-1 text-[11px] font-semibold text-ink-2 sm:text-xs"><span className="sm:hidden">{d.replace(/^ال/, "").slice(0, 4)}</span><span className="hidden sm:inline">{d}</span></th>)}</tr></thead>
        <tbody>
          {hours.map((h) => (
            <tr key={h}>
              <th scope="row" className="font-semibold text-ink-2">{hourShort(h)}</th>
              {DOW.map((d, i) => {
                const c = at.get(`${i}-${h}`);
                if (!c || c.revenue <= 0) return <td key={d} className="h-11 rounded-md bg-muted/60 text-ink-3"><span aria-label="ما فيه">·</span></td>;
                const text = <span className="num">{big ? (c.revenue / 1000).toFixed(1) : Math.round(c.revenue)}</span>;
                const cls = cn("grid h-11 place-items-center rounded-md font-semibold", STEPS[Math.min(4, Math.floor((c.revenue / max) * 5))]);
                const tip = `${d} ${hourShort(h)}: ${sar(c.revenue)} ر.س من ${nOrders(c.orders)}`;
                return <td key={d} className="p-0">{link ? <Link href={link(i, h)} title={tip} className={cls}><span aria-hidden>{text}</span><span className="sr-only">{tip}</span></Link> : <span className={cls}>{text}</span>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm text-ink-3">{big ? "الأرقام بالألف ريال" : "الأرقام بالريال"}. الأغمق مبيعاته أكثر.</p>
    </div>
  );
}

export async function TimesView({ ctx }: { ctx: ReportCtx }) {
  const r = await ctx.rpc<Heat>("heatmap_report");
  if (!r) return <Failed />;
  const b = r.break_even, over = b.status === "ok" && (b.avg_sales ?? 0) >= (b.sales_needed ?? 0);
  return (
    <>
      <Section title="كم لازم تبيع في اليوم؟" hint="عشان تغطي الإيجار والرواتب، من شغلك آخر 30 يوم">
        {b.status === "ok" ? (
          <>
            <div className="flex flex-wrap items-baseline gap-x-2"><span className="num font-display text-4xl font-bold leading-none">{sar(b.sales_needed)}</span><span className="text-ink-3">ر.س كل يوم شغل، واللي فوقها ربح</span></div>
            <Notice tone={over ? "good" : "warn"} icon={over ? Star : CircleAlert}>أنت تبيع <span className="num">{sar(b.avg_sales)}</span> ر.س في اليوم بالمتوسط، {over ? "يعني مغطّي وتكسب." : "يعني أقل من المطلوب."}</Notice>
            <p className="text-sm text-ink-3">الثابت عليك <span className="num">{sar(b.fixed_per_day)}</span> ر.س في اليوم، ويبقى لك <span className="num">{b.margin_pct}%</span> من كل بيعة بعد الضريبة والتكلفة وباقي المصاريف.</p>
          </>
        ) : (
          <Notice tone="info" icon={Info}>{b.status === "early" ? "نحتاج أسبوع شغل على الأقل عشان نحسبها لك." : b.status === "no_fixed" ? <>سجّل إيجار الموقع والرواتب في <Link className="underline underline-offset-4" href={`${ctx.base}/expenses`}>المصاريف</Link>، ونقول لك كم لازم تبيع كل يوم.</> : "تكلفة أصنافك ومصاريفك أعلى من مبيعاتك، فمهما بعت ما تغطي الثابت. ابدأ بالأسعار والتكلفة."}</Notice>
        )}
      </Section>
      {r.cells.length ? (
        <>
          <Card className={cn("grid gap-4 px-3 sm:px-5 lg:row-span-2", HALF)}><div className="px-2 sm:px-0"><h2 className="font-display text-lg font-bold">أقوى الأوقات</h2><p className="mt-0.5 text-sm text-ink-3">اضغط أي خانة وشوف طلباتها</p></div>
            <Heatmap cells={r.cells} link={(dow, hour) => ctx.orders("revenue", { dow, hour })} /></Card>
          <Section title="متوسط كل يوم" hint="مبيعات اليوم مقسومة على كم مرة جا في الفترة">
            <Ranked unit="ر.س" rows={r.dows.map((d) => ({ key: String(d.dow), name: DOW[d.dow], value: d.avg, href: d.revenue ? ctx.orders("revenue", { dow: d.dow }) : undefined, sub: `${nOrders(d.orders)} في ${nDays(d.days)}` }))} />
          </Section>
        </>
      ) : <EmptyState icon={Clock} title="ما فيه مبيعات في هذي الفترة" text="جرّب فترة أطول." />}
    </>
  );
}

const SEG = { new: "أول مرة يجون", returning: "رجعوا لك", unknown: "غير محدد (من غير لوحة)" } as const;

export async function CustomersView({ ctx }: { ctx: ReportCtx }) {
  const r = await ctx.rpc<Customers>("customers_report");
  if (!r) return <Failed />;
  const text = encodeURIComponent(`هلا، معك ${ctx.m.tenant.name}. اشتقنا لك! مرّ علينا ولك علينا ضيافة.`);
  return (
    <>
      <Section title="جديد ولا راجع؟">
        {r.segments.length ? (
          <Ranked unit="ر.س" rows={r.segments.map((s) => ({ key: s.key, name: SEG[s.key], value: s.revenue, href: s.revenue ? ctx.orders("revenue", { seg: s.key }) : undefined, sub: `${s.key === "unknown" ? "" : `${nCustomers(s.customers)} · `}${nOrders(s.orders)}` }))} />
        ) : <EmptyState icon={UserRound} title="ما فيه طلبات في هذي الفترة" />}
      </Section>
      {r.top.length ? (
        <Section title="أحسن عملائك" className="lg:row-span-2">
          <Ranked unit="ر.س" rows={r.top.map((c) => ({ key: c.id, name: [c.plate, c.car].filter(Boolean).join(" · ") || "عميل", value: c.revenue, href: ctx.orders("revenue", { customer: c.id }), sub: <>{nOrders(c.orders)}{c.phone_hint ? <> · جواله آخره <span className="num">{c.phone_hint}</span></> : null}</> }))} />
        </Section>
      ) : null}
      <section className={cn("grid gap-2.5", HALF)}>
        <div className="px-1"><h2 className="font-display text-lg font-bold">اللي بطّلوا يجون</h2>
          <p className="text-sm text-ink-3">{r.lost_count ? <>{nCustomers(r.lost_count)}، جو أكثر من مرة وغابوا 30 يوم. كان دخلك منهم <span className="num">{sar(r.lost_spent)}</span> ر.س</> : "عملاء جو أكثر من مرة وغابوا 30 يوم"}</p></div>
        {r.lost.length ? (
          <ul className={listCard}>
            {r.lost.map((c) => {
              const wa = waNumber(c.phone);
              return (
                <li key={c.id} className="flex min-h-18 items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1"><b className="block truncate font-semibold">{[c.plate, c.car].filter(Boolean).join(" · ") || "عميل"}</b>
                    <span className="text-sm text-ink-3">غايب من {nDays(c.days)} · {nOrders(c.orders)} بـ <span className="num">{sar(c.spent)}</span> ر.س</span></div>
                  {wa ? <a href={`https://wa.me/${wa}?text=${text}`} target="_blank" rel="noreferrer" className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-full bg-good-bg px-4 text-sm font-bold text-good"><MessageCircle aria-hidden className="size-4.5" /> واتساب</a> : <span className="shrink-0 text-xs text-ink-3">ما عندنا جواله</span>}
                </li>
              );
            })}
          </ul>
        ) : <EmptyState icon={Sparkles} title="ما فيه أحد غايب" text="عملاؤك يرجعون لك. الله يبارك." />}
      </section>
    </>
  );
}

export async function KitchenView({ ctx }: { ctx: ReportCtx }) {
  const r = await ctx.rpc<Kitchen>("kitchen_report");
  if (!r) return <Failed />;
  if (!r.timed) return <EmptyState icon={ChefHat} title="ما فيه أوقات مسجّلة" text="الوقت ينحسب من وصول الطلب للمطبخ لين يضغط «جاهز»." />;
  const slow = [...r.hours].sort((a, b) => b.avg - a.avg)[0];
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Tile label="الطلب العادي" value={sar(r.median)} unit="دقيقة" />
        <Tile label="المتوسط" value={sar(r.avg)} unit="دقيقة" />
        <Tile label="أبطأ 10%" value={sar(r.slow_10pct)} unit="دقيقة" />
        <Tile label="فوق 10 دقائق" value={sar(r.late)} unit="طلب" tone={r.late ? "bad" : undefined} href={r.late ? ctx.orders("slow") : undefined} />
      </div>
      <Section title="كل ساعة كم تاخذ" hint={slow ? <>أبطأ وقت: {hourShort(slow.hour)}، الطلب ياخذ <span className="num">{slow.avg}</span> دقيقة</> : null}>
        <BarChart peak title="متوسط دقايق التجهيز كل ساعة" labelEvery={r.hours.length > 12 ? 2 : 1} bars={[...r.hours].sort((a, b) => ((a.hour + 18) % 24) - ((b.hour + 18) % 24)).map((h) => ({ key: String(h.hour), label: hourShort(h.hour), value: h.avg, tip: `${h.avg} دقيقة · ${nOrders(h.orders)}` }))} />
      </Section>
      <Link href={ctx.orders("slow")} className="inline-flex min-h-12 items-center px-1 font-semibold text-sky-700">أبطأ الطلبات وحدة وحدة</Link>
      {r.untimed ? <p className="px-1 text-sm text-ink-3">{nOrders(r.untimed)} ما ضغطوا لها «جاهز»، فما انحسب.</p> : null}
    </>
  );
}
