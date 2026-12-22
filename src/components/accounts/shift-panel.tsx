"use client";

import { useState, useTransition } from "react";
import { Banknote, Boxes, Check, ChevronRight, CircleCheck, CreditCard, HandCoins, Landmark, LoaderCircle, Lock, ReceiptText, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { closeShift } from "@/app/t/[slug]/accounts-actions";
import { normalizeNumber } from "@/lib/validation";
import { money, riyadhTime } from "@/components/orders/labels";
import { useOutbox } from "@/hooks/use-offline";
import { Card, IconTile, NightPanel, Notice, listCard } from "@/components/kit";
import { StartShiftForm } from "./start-shift";
import { ErrorNote } from "@/components/error-note";
import { StockCount } from "@/components/stock/stock-count";
import { StockMoves } from "@/components/stock/stock-moves";
import type { CountItem } from "@/components/stock/types";
import { safely } from "@/lib/safely";
import { CashMoves, MovementList, type Movement, type Receiver } from "./cash-moves";

/** blind = المندوب: السيرفر ما يرجّع الكاش المفروض أصلاً قبل العدّ */
export type ShiftNumbers = {
  blind?: boolean; opening_cash: number; unpaid_count: number; unpaid_total: number; cash_in?: number; cash_expenses?: number; handovers?: number;
  cash?: number; card?: number; transfer?: number; paid_count?: number; cash_refunds?: number; cash_corrections?: number; expected_cash?: number;
};
export type OpenedShift = { id: string; openedAt: string; openedBy: string; gap: number; numbers: ShiftNumbers; movements: Movement[] };
export type ClosedShift = {
  id: string; openedAt: string; closedAt: string; openedBy: string; closedBy: string; gap: number; note: string | null;
  summary: ShiftNumbers & { counted_cash: number; difference: number; late_cash?: number; corrected_difference?: number; handed_after?: number; counted_card?: number | null; corrected_card?: number; corrected_card_difference?: number | null };
};

/** due = آخر وردية تقفّلت والبضاعة ما انعدّت بعدها. null = المالك ما شغّل البضاعة، فما يظهر عنها شي */
export type ShiftStock = { truckId: string; items: CountItem[]; due: boolean };

type Closing = { cash: number; card: number | null };
const n = (v: unknown) => Number(v ?? 0);

export function ShiftPanel({ slug, open, closed, manager, receivers, stock }: {
  slug: string; open: OpenedShift | null; closed: ClosedShift[]; manager: boolean; receivers: Receiver[]; stock: ShiftStock | null;
}) {
  // النتيجة هنا (مش جوه الوردية) عشان تفضل ظاهرة بعد ما الصفحة تتحدث والوردية تختفي
  const [result, setResult] = useState<Closing | null>(null);
  // العدّ شاشة لحاله: وهو يعدّ ما يشوف كاش الوردية ولا الورديات اللي قبلها، لا المندوب ولا المدير
  const [counting, setCounting] = useState(false);
  const [stocking, setStocking] = useState(false);
  const [stocked, setStocked] = useState(false);
  const countStock = () => { setResult(null); setStocked(false); setStocking(true); window.scrollTo({ top: 0 }); };
  const last = closed[0];
  const step = result !== null ? 3 : open ? 1 : 0;
  if (stock && stocking) {
    return <StockCount slug={slug} truckId={stock.truckId} items={stock.items} later="أعدّها بعدين" onLater={() => setStocking(false)} onDone={() => { setStocking(false); setStocked(true); window.scrollTo({ top: 0 }); }} />;
  }
  return (
    <div className="grid gap-5">
      {stocked ? <Notice tone="good" icon={CircleCheck} role="status">انحفظ عدّ البضاعة. يعطيك العافية.</Notice> : null}
      {result !== null ? (
        <>
          <Steps at={step} />
          <Card className="grid justify-items-center gap-3 px-5 py-8 text-center">
            <span aria-hidden className="grid size-18 place-items-center rounded-full bg-good-bg text-good"><Check className="size-10" strokeWidth={2.6} /></span>
            <h2 className="font-display text-2xl font-bold">الوردية تقفّلت</h2>
            {result.card === null ? <Diff value={result.cash} /> : (
              <dl className="grid justify-items-center gap-2">
                {([["الدرج", result.cash], ["الشبكة", result.card]] as const).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-3"><dt className="font-semibold text-ink-2">{k}</dt><dd><Diff value={v} /></dd></div>
                ))}
              </dl>
            )}
            <p className="text-ink-3">يعطيك العافية. باقي تسلّم الكاش للمدير من تحت.</p>
            {stock ? (
              <>
                <Button size="xl" className="mt-1 w-full" onClick={countStock}><Boxes /> باقي عدّ البضاعة</Button>
                <Button variant="ghost" size="lg" className="w-full" onClick={() => setResult(null)}>أعدّها بعدين</Button>
              </>
            ) : <Button variant="secondary" size="xl" className="mt-1 w-full" onClick={() => setResult(null)}>تمام</Button>}
          </Card>
        </>
      ) : open && counting ? (
        <CountStep slug={slug} shift={open} onBack={() => setCounting(false)} onClosed={(d) => { setResult(d); setCounting(false); }} />
      ) : open ? <OpenShift slug={slug} shift={open} manager={manager} receivers={receivers} stock={stock} onCount={() => { setStocked(false); setCounting(true); }} /> : (
        <>
          <Steps at={step} />
          <Card><StartShiftForm slug={slug} /></Card>
        </>
      )}

      {stock?.due && result === null && !(open && counting) ? (
        <Card className="grid gap-4">
          <div className="flex items-center gap-3">
            <IconTile icon={Boxes} tone="warn" />
            <div>
              <h2 className="font-display text-lg font-bold leading-snug">باقي تعدّ البضاعة</h2>
              <p className="text-sm text-ink-3">الوردية تقفّلت وما انعدّت. دقيقة وتخلص.</p>
            </div>
          </div>
          <Button size="xl" onClick={countStock}>عدّ البضاعة</Button>
        </Card>
      ) : null}

      {!open && last && n(last.summary?.handed_after) < n(last.summary?.counted_cash) ? (
        <Card className="grid gap-4">
          <div className="flex items-center gap-3">
            <IconTile icon={HandCoins} />
            <div>
              <h2 className="font-display text-lg font-bold leading-snug">كاش آخر وردية</h2>
              <p className="text-sm text-ink-3">انعدّ <b className="num">{money(n(last.summary?.counted_cash))}</b> ر.س{n(last.summary?.handed_after) ? <> · تسلّم منه <b className="num">{money(n(last.summary?.handed_after))}</b></> : null}</p>
            </div>
          </div>
          <CashMoves slug={slug} shiftId={last.id} manager={manager} receivers={receivers} kinds={["handover"]} />
        </Card>
      ) : null}

      {closed.length && !(open && counting) ? (
        <section className="grid gap-2">
          <h2 className="px-1 font-display text-lg font-bold">آخر الورديات</h2>
          <ul className={listCard}>
            {closed.map((s) => <ClosedRow key={s.id} s={s} />)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function ClosedRow({ s }: { s: ClosedShift }) {
  const x = s.summary;
  return (
    <li className="grid gap-1.5 px-4 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold leading-snug">{riyadhTime(s.openedAt)} إلى {riyadhTime(s.closedAt, false)}</p>
        <Diff value={n(x?.corrected_difference ?? x?.difference)} small />
      </div>
      <p className="text-sm text-ink-3">
        {s.openedBy === s.closedBy ? s.openedBy : `فتحها ${s.openedBy} وقفّلها ${s.closedBy}`} · المفروض <b className="num text-ink-2">{money(n(x?.expected_cash))}</b> · انعدّ <b className="num text-ink-2">{money(n(x?.counted_cash))}</b>
      </p>
      {x?.counted_card != null && x.corrected_card !== undefined ? (
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-ink-3">الشبكة المسجّلة <b className="num text-ink-2">{money(n(x.corrected_card))}</b> · الجهاز <b className="num text-ink-2">{money(n(x.counted_card))}</b> {n(x.corrected_card_difference) ? <Diff value={n(x.corrected_card_difference)} small /> : null}</p>
      ) : null}
      {n(x?.handovers) || n(x?.handed_after) ? (
        <p className="text-sm text-ink-3">تسليم أثناء الوردية <b className="num text-ink-2">{money(n(x?.handovers))}</b> · بعدها <b className="num text-ink-2">{money(n(x?.handed_after))}</b></p>
      ) : null}
      {s.gap ? <Gap value={s.gap} /> : null}
      {n(x?.late_cash) ? <p className="text-sm font-semibold text-warn">كاش وصل بعد التقفيل <span className="num">{money(n(x?.late_cash))}</span> ومحسوب في الفرق</p> : null}
      {s.note ? <p className="text-sm text-ink-2">«{s.note}»</p> : null}
    </li>
  );
}

const STEPS = ["افتح", "اشتغل", "عدّ وقفّل"];
/** الوردية ثلاث خطوات. at = الخطوة الحالية (3 = خلصت كلها) */
function Steps({ at }: { at: number }) {
  return (
    <ol aria-label="خطوات الوردية" className="flex items-center gap-2 px-1">
      {STEPS.map((s, i) => (
        <li key={s} aria-current={i === at ? "step" : undefined} className={cn("flex items-center gap-2", i > 0 && "flex-1")}>
          {i > 0 ? <span aria-hidden className={cn("h-0.5 min-w-3 flex-1 rounded-full", i <= at ? "bg-good" : "bg-input")} /> : null}
          <span className={cn("num grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold", i < at ? "bg-good text-white" : i === at ? "bg-sky-700 text-white" : "bg-muted text-ink-3")}>
            {i < at ? <Check aria-label="تم" className="size-4" strokeWidth={3} /> : i + 1}
          </span>
          <span className={cn("text-sm font-semibold", i === at ? "text-ink" : "text-ink-3")}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

function OpenShift({ slug, shift, manager, receivers, stock, onCount }: {
  slug: string; shift: OpenedShift; manager: boolean; receivers: Receiver[]; stock: ShiftStock | null; onCount: () => void;
}) {
  const x = shift.numbers;
  const rows: [string, number, "+" | "−"][] = ([
    ["كاش البداية", n(x.opening_cash), "+"],
    ...(x.blind ? [] : [["مبيعات كاش", n(x.cash), "+"], ["مرتجع كاش", n(x.cash_refunds), "−"], ["تصحيح طريقة الدفع", n(x.cash_corrections), "+"]]),
    ["كاش انضاف", n(x.cash_in), "+"],
    ["مصاريف من الدرج", n(x.cash_expenses), "−"],
    ["كاش تسلّم", n(x.handovers), "−"],
  ] as [string, number, "+" | "−"][]).filter(([, v], i) => i === 0 || v !== 0);

  return (
    <>
      <Steps at={1} />
      <NightPanel label="الوردية الحالية">
        <div>
          <h2 className={x.blind ? "flex items-center gap-2.5 font-display text-3xl font-bold" : "text-night-ink-2"}>
            {x.blind ? <><span aria-hidden className="size-3 animate-pulse rounded-full bg-[#6fe08a]" /> الوردية شغّالة</> : "الكاش المفروض في الدرج"}
          </h2>
          {!x.blind ? (
            <p className="mt-1 flex items-baseline gap-2 font-display text-6xl font-bold leading-none tracking-tight">
              <span className="num">{money(n(x.expected_cash))}</span> <span className="text-xl font-semibold text-night-ink-2">ر.س</span>
            </p>
          ) : null}
          <p className="mt-2 text-sm text-night-ink-2">بدأها {shift.openedBy} · {riyadhTime(shift.openedAt)}</p>
        </div>
        <Button size="xl" className="bg-white text-night-900 hover:bg-white/90" onClick={() => { onCount(); window.scrollTo({ top: 0 }); }}><Lock /> عدّ وقفّل الوردية</Button>
      </NightPanel>

      <CashMoves slug={slug} shiftId={shift.id} manager={manager} receivers={receivers} />
      {stock ? <StockMoves slug={slug} truckId={stock.truckId} items={stock.items} drawer="only" /> : null}

      <Card className="grid gap-3">
        <h2 className="font-display text-lg font-bold">{x.blind ? "اللي دخل وطلع" : "من وين جا الرقم؟"}</h2>
        <dl className="grid gap-2">
          {rows.map(([k, v, sign], i) => (
            <div key={k} className="flex items-baseline justify-between gap-3">
              <dt className="text-ink-2">{k}</dt>
              <dd className="num font-display font-bold">{i === 0 ? "" : (sign === "+") === (v > 0) ? "+" : "−"}{money(Math.abs(v))}</dd>
            </div>
          ))}
          {!x.blind ? (
            <div className="flex items-baseline justify-between gap-3 border-t-2 border-dashed border-line pt-2">
              <dt className="font-semibold">المفروض في الدرج</dt><dd className="num font-display text-xl font-bold">{money(n(x.expected_cash))}</dd>
            </div>
          ) : null}
        </dl>
        {!x.blind ? (
          <dl className="grid grid-cols-3 gap-2 text-center">
            {([[CreditCard, "شبكة", money(n(x.card))], [Landmark, "تحويل", money(n(x.transfer))], [ReceiptText, "طلب مدفوع", n(x.paid_count)]] as const).map(([Icon, k, v]) => (
              <div key={k} className="flex flex-col-reverse items-center rounded-2xl bg-muted px-2 py-2.5"><dt className="flex items-center gap-1 text-xs text-ink-2"><Icon aria-hidden className="size-3.5" /> {k}</dt><dd className="num font-display text-lg font-bold">{v}</dd></div>
            ))}
          </dl>
        ) : null}
        {manager && shift.gap ? <Gap value={shift.gap} /> : null}
      </Card>

      <MovementList slug={slug} items={shift.movements} manager={manager} canVoid />
    </>
  );
}

function CountStep({ slug, shift, onBack, onClosed }: { slug: string; shift: OpenedShift; onBack: () => void; onClosed: (r: Closing) => void }) {
  const x = shift.numbers;
  const [counted, setCounted] = useState("");
  const [card, setCard] = useState("");
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const waiting = useOutbox(slug).length;
  return (
    <>
      <Steps at={2} />
      {n(x.unpaid_count) > 0 ? (
        <Notice tone="warn" icon={TriangleAlert}>فيه <span className="num">{n(x.unpaid_count)}</span> طلب ما اندفع (<span className="num">{money(n(x.unpaid_total))}</span> ر.س). خلّصها قبل التقفيل.</Notice>
      ) : null}
      {waiting > 0 ? <Notice tone="warn" icon={TriangleAlert}>على الجهاز <span className="num">{waiting}</span> طلب ما وصل بعد. شغّل النت وانتظر لين يخلص، وبعدها قفّل.</Notice> : null}
      <Card>
        <form className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!sure) { setSure(true); return; }
            start(async () => {
              setError(null);
              const r = await safely(closeShift(slug, shift.id, counted, note, card));
              if (r.error) { setError(r.error); setSure(false); } else onClosed({ cash: r.difference ?? 0, card: r.cardDifference ?? null });
            });
          }}>
          {sure ? (
            <div className="grid gap-2 py-3 text-center" role="status">
              <h2 className="font-semibold text-ink-2">عدّيت الدرج وطلع</h2>
              <p className="flex items-baseline justify-center gap-2 font-display text-6xl font-bold leading-none"><span className="num">{counted}</span> <span className="text-xl font-semibold text-ink-3">ر.س</span></p>
              {card === "" ? <p className="font-semibold text-warn">ما كتبت إجمالي جهاز الشبكة. لو فيه بيع شبكة يوصل تنبيه لصاحب العربة.</p>
                : <p className="text-lg font-semibold text-ink-2">وجهاز الشبكة <span className="num font-display font-bold text-ink">{card}</span> ر.س</p>}
              <p className="text-ink-3">بعد التقفيل ما تتغيّر الأرقام.</p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <IconTile icon={Banknote} className="size-12" />
                <div>
                  <h2 className="font-display text-2xl font-bold leading-tight">عدّ الدرج</h2>
                  <p className="mt-0.5 text-sm text-ink-3">طلّع كل الكاش وعدّه، الورق والمعدن.</p>
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="counted" className="text-base">كم طلع؟</Label>
                <Input id="counted" inputMode="decimal" dir="ltr" autoFocus value={counted} onChange={(e) => setCounted(normalizeNumber(e.target.value))}
                  placeholder="0" className="num h-18 text-center font-display text-4xl font-bold" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="card-total" className="flex items-center gap-2 text-base"><CreditCard aria-hidden className="size-5 text-ink-3" /> كم إجمالي جهاز الشبكة؟</Label>
                <Input id="card-total" inputMode="decimal" dir="ltr" value={card} onChange={(e) => setCard(normalizeNumber(e.target.value))} aria-describedby="card-hint"
                  placeholder="0" className="num h-14 text-center font-display text-2xl font-bold" />
                <p id="card-hint" className="text-sm text-ink-3">سوّ موازنة من الجهاز وانقل الإجمالي. ما بعت شبكة؟ اكتب 0.</p>
              </div>
              <Input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder="ملاحظة (اختياري)" aria-label="ملاحظة التقفيل" />
            </>
          )}
          <Button type="submit" size="xl" disabled={pending || counted === ""}>
            {pending ? <LoaderCircle className="animate-spin" /> : sure ? <Lock /> : null} {sure ? "العدّ نهائي، قفّل" : "التالي"}
          </Button>
          {sure ? <Button type="button" variant="ghost" disabled={pending} onClick={() => setSure(false)}>أعدّ مرة ثانية</Button>
            : <Button type="button" variant="ghost" onClick={onBack}><ChevronRight /> رجوع للوردية</Button>}
          {error ? <ErrorNote text={error} /> : null}
        </form>
      </Card>
    </>
  );
}

function Gap({ value }: { value: number }) {
  return <p className="text-sm font-semibold text-warn">الدرج بدأ {value < 0 ? "ناقص" : "زايد"} <span className="num">{money(Math.abs(value))}</span> ر.س عن اللي انترك فيه</p>;
}

/** الفرق: صفر = مضبوط · سالب = عجز · موجب = زيادة */
function Diff({ value, small }: { value: number; small?: boolean }) {
  const tone = value === 0 ? "bg-good-bg text-good" : value < 0 ? "bg-bad-bg text-bad" : "bg-warn-bg text-warn";
  const text = value === 0 ? "مضبوط" : value < 0 ? "عجز" : "زيادة";
  return (
    <span className={cn("inline-flex items-center justify-center gap-1.5 rounded-full font-bold", tone, small ? "shrink-0 px-2.5 py-1 text-xs" : "px-5 py-2.5 text-xl")}>
      {value === 0 ? <CircleCheck aria-hidden className={small ? "size-3.5" : "size-5"} /> : null}{text}{value !== 0 ? <><span className="num">{money(Math.abs(value))}</span> ر.س</> : null}
    </span>
  );
}
