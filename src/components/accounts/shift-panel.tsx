"use client";

import { useState, useTransition } from "react";
import { CircleCheck, LoaderCircle, Lock, TriangleAlert, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { closeShift } from "@/app/t/[slug]/accounts-actions";
import { normalizeNumber } from "@/lib/validation";
import { money, riyadhTime } from "@/components/orders/labels";
import { useOutbox } from "@/hooks/use-offline";
import { StartShiftForm } from "./start-shift";
import { CashMoves, MovementList, type Movement, type Receiver } from "./cash-moves";

/** blind = المندوب: السيرفر ما يرجّع الكاش المفروض أصلاً قبل العدّ */
export type ShiftNumbers = {
  blind?: boolean; opening_cash: number; unpaid_count: number; unpaid_total: number; cash_in?: number; cash_expenses?: number; handovers?: number;
  cash?: number; card?: number; transfer?: number; paid_count?: number; cash_refunds?: number; cash_corrections?: number; expected_cash?: number;
};
export type OpenedShift = { id: string; openedAt: string; openedBy: string; gap: number; numbers: ShiftNumbers; movements: Movement[] };
export type ClosedShift = {
  id: string; openedAt: string; closedAt: string; openedBy: string; closedBy: string; gap: number; note: string | null;
  summary: ShiftNumbers & { counted_cash: number; difference: number; late_cash?: number; corrected_difference?: number; handed_after?: number };
};

const n = (v: unknown) => Number(v ?? 0);

export function ShiftPanel({ slug, open, closed, manager, receivers }: {
  slug: string; open: OpenedShift | null; closed: ClosedShift[]; manager: boolean; receivers: Receiver[];
}) {
  // النتيجة هنا (مش جوه الوردية) عشان تفضل ظاهرة بعد ما الصفحة تتحدث والوردية تختفي
  const [result, setResult] = useState<number | null>(null);
  const last = closed[0];
  return (
    <div className="grid gap-4">
      {result !== null ? (
        <section className="grid place-items-center gap-3 rounded-[var(--radius-card)] border border-line bg-card p-6 text-center shadow-[var(--shadow-card)]">
          <CircleCheck className="size-12 text-good" />
          <h1 className="font-display text-xl font-bold">الوردية تقفّلت</h1>
          <Diff value={result} />
          <p className="text-sm text-ink-3">باقي تسلّم الكاش للمدير من تحت.</p>
          <Button variant="secondary" size="lg" className="w-full max-w-xs" onClick={() => setResult(null)}>تمام</Button>
        </section>
      ) : open ? <OpenShift slug={slug} shift={open} manager={manager} receivers={receivers} onClosed={setResult} /> : (
        <section className="rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]"><StartShiftForm slug={slug} /></section>
      )}

      {!open && last && n(last.summary?.handed_after) < n(last.summary?.counted_cash) ? (
        <section className="grid gap-3 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]">
          <div>
            <h2 className="font-display text-lg font-bold">كاش آخر وردية</h2>
            <p className="text-sm text-ink-3">انعدّ <b className="num">{money(n(last.summary?.counted_cash))}</b> ر.س{n(last.summary?.handed_after) ? <> · تسلّم منه <b className="num">{money(n(last.summary?.handed_after))}</b></> : null}</p>
          </div>
          <CashMoves slug={slug} shiftId={last.id} manager={manager} receivers={receivers} kinds={["handover"]} />
        </section>
      ) : null}

      {closed.length ? (
        <section className="grid gap-2">
          <h2 className="px-1 font-display text-lg font-bold">آخر الورديات</h2>
          <ul className="grid gap-2">
            {closed.map((s) => (
              <li key={s.id} className="flex items-start gap-3 rounded-2xl border border-line bg-card p-3.5">
                <div className="min-w-0 flex-1 text-xs text-ink-3">
                  <p className="text-sm font-semibold text-ink">{riyadhTime(s.openedAt)} إلى {riyadhTime(s.closedAt, false)}</p>
                  <p>{s.openedBy === s.closedBy ? s.openedBy : `فتحها ${s.openedBy} وقفّلها ${s.closedBy}`}</p>
                  <p>المفروض <span className="num">{money(n(s.summary?.expected_cash))}</span> · انعدّ <span className="num">{money(n(s.summary?.counted_cash))}</span></p>
                  {n(s.summary?.handovers) || n(s.summary?.handed_after) ? (
                    <p>تسليم أثناء الوردية <span className="num">{money(n(s.summary?.handovers))}</span> · بعدها <span className="num">{money(n(s.summary?.handed_after))}</span></p>
                  ) : null}
                  {s.gap ? <Gap value={s.gap} /> : null}
                  {n(s.summary?.late_cash) ? <p className="font-semibold text-amber-900">كاش وصل بعد التقفيل <span className="num">{money(n(s.summary?.late_cash))}</span> ومحسوب في الفرق</p> : null}
                  {s.note ? <p>«{s.note}»</p> : null}
                </div>
                <Diff value={n(s.summary?.corrected_difference ?? s.summary?.difference)} small />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function OpenShift({ slug, shift, manager, receivers, onClosed }: {
  slug: string; shift: OpenedShift; manager: boolean; receivers: Receiver[]; onClosed: (difference: number) => void;
}) {
  const x = shift.numbers;
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const waiting = useOutbox(slug).length;

  const rows: [string, number, boolean?][] = [
    ["فكّة أول الوردية", n(x.opening_cash)],
    ...(x.blind ? [] : ([["مبيعات كاش", n(x.cash)], ["مرتجع كاش", n(x.cash_refunds), true], ["تصحيح طريقة الدفع", n(x.cash_corrections)]] as [string, number, boolean?][])),
    ["فكّة زيادة", n(x.cash_in)],
    ["مصاريف من الدرج", n(x.cash_expenses), true],
    ["كاش تسلّم", n(x.handovers), true],
  ];

  return (
    <div className="grid gap-4">
      <section className="grid gap-4 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-sky-50 text-sky-700"><Wallet className="size-6" /></span>
          {x.blind ? (
            <div className="flex-1">
              <h1 className="font-display text-xl font-bold">الوردية شغّالة</h1>
              <p className="text-sm text-ink-3">بدأها {shift.openedBy} · {riyadhTime(shift.openedAt)}</p>
            </div>
          ) : (
            <div className="flex-1">
              <h1 className="text-sm text-ink-3">الكاش المفروض في الدرج</h1>
              <p className="num font-display text-3xl font-bold">{money(n(x.expected_cash))} <small className="text-base font-normal text-ink-3">ر.س</small></p>
              <p className="text-xs text-ink-3">بدأها {shift.openedBy} · {riyadhTime(shift.openedAt)}</p>
            </div>
          )}
        </div>
        <dl className="grid gap-1.5 text-sm">
          {rows.filter(([, v], i) => i === 0 || v !== 0).map(([k, v, minus]) => (
            <div key={k} className="flex justify-between"><dt className="text-ink-3">{k}</dt><dd dir="ltr" className="num font-semibold">{minus ? "−" : ""}{money(v)}</dd></div>
          ))}
          {!x.blind ? (
            <>
              <div className="my-1 border-t border-line" />
              <div className="flex justify-between"><dt className="text-ink-3">شبكة</dt><dd className="num font-semibold">{money(n(x.card))}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-3">تحويل</dt><dd className="num font-semibold">{money(n(x.transfer))}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-3">طلبات مدفوعة</dt><dd className="num font-semibold">{n(x.paid_count)}</dd></div>
            </>
          ) : null}
        </dl>
        {manager && shift.gap ? <Gap value={shift.gap} /> : null}
      </section>

      <CashMoves slug={slug} shiftId={shift.id} manager={manager} receivers={receivers} />
      <MovementList slug={slug} items={shift.movements} manager={manager} canVoid />

      {n(x.unpaid_count) > 0 ? (
        <Warning>فيه <span className="num">{n(x.unpaid_count)}</span> طلب ما اندفع (<span className="num">{money(n(x.unpaid_total))}</span> ر.س). خلّصها قبل التقفيل.</Warning>
      ) : null}
      {waiting > 0 ? <Warning>على الجهاز <span className="num">{waiting}</span> طلب ما وصل بعد. شغّل النت وانتظر لين يخلص، وبعدها قفّل.</Warning> : null}

      <form className="grid gap-4 rounded-[var(--radius-card)] border-2 border-sky-200 bg-sky-50/50 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!sure) { setSure(true); return; }
          start(async () => {
            setError(null);
            const r = await closeShift(slug, shift.id, counted, note);
            if (r.error) { setError(r.error); setSure(false); } else onClosed(r.difference ?? 0);
          });
        }}>
        <h2 className="font-display text-lg font-bold">قفّل الوردية</h2>
        {sure ? (
          <div className="grid gap-1 text-center">
            <p className="font-semibold">عدّيت الدرج وطلع</p>
            <p className="num font-display text-3xl font-bold">{counted} <small className="text-base font-normal text-ink-3">ر.س</small></p>
            <p className="text-sm text-ink-3">بعد التقفيل ما يتغيّر الرقم.</p>
          </div>
        ) : (
          <>
            <div className="grid gap-2">
              <Label htmlFor="counted" className="text-base">عدّ كل الكاش في الدرج. كم طلع؟</Label>
              <Input id="counted" inputMode="decimal" dir="ltr" value={counted} onChange={(e) => setCounted(normalizeNumber(e.target.value))}
                placeholder="0" className="num h-14 text-center font-display text-2xl font-bold" />
            </div>
            <Input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder="ملاحظة (اختياري)" aria-label="ملاحظة التقفيل" />
          </>
        )}
        <Button type="submit" size="xl" disabled={pending || counted === ""}>
          {pending ? <LoaderCircle className="animate-spin" /> : <Lock />} {sure ? "العدّ نهائي، قفّل" : "التالي"}
        </Button>
        {sure ? <Button type="button" variant="ghost" disabled={pending} onClick={() => setSure(false)}>أعدّ مرة ثانية</Button> : null}
        {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
      </form>
    </div>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-2xl bg-amber-100 p-3.5 text-sm font-semibold text-amber-900">
      <TriangleAlert className="size-5 shrink-0" /><span className="flex-1">{children}</span>
    </p>
  );
}

function Gap({ value }: { value: number }) {
  return <p className="text-xs font-semibold text-bad">الدرج بدأ {value < 0 ? "ناقص" : "زايد"} <span className="num">{money(Math.abs(value))}</span> ر.س عن اللي انترك فيه</p>;
}

/** الفرق: صفر = مضبوط · سالب = عجز · موجب = زيادة */
function Diff({ value, small }: { value: number; small?: boolean }) {
  const tone = value === 0 ? "bg-good-bg text-good" : value < 0 ? "bg-bad-bg text-bad" : "bg-amber-100 text-amber-900";
  const text = value === 0 ? "مضبوط" : value < 0 ? "عجز" : "زيادة";
  return (
    <span className={cn("num inline-flex items-center justify-center gap-1.5 rounded-full font-bold", tone, small ? "shrink-0 px-2.5 py-1 text-xs" : "px-4 py-2 text-base")}>
      {text}{value !== 0 ? ` ${money(Math.abs(value))} ر.س` : ""}
    </span>
  );
}
