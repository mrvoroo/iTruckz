"use client";

import { useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleCheck, LoaderCircle, Lock, TriangleAlert, Unlock, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { openShift, closeShift } from "@/app/t/[slug]/accounts-actions";
import { normalizeNumber } from "@/lib/validation";
import { money, riyadhTime } from "@/components/orders/labels";

export type ShiftNumbers = {
  cash: number; card: number; transfer: number; paid_count: number; cash_refunds: number; cash_corrections?: number;
  unpaid_count: number; unpaid_total: number; opening_cash: number; expected_cash: number;
};
export type ClosedShift = { id: string; openedAt: string; closedAt: string; summary: ShiftNumbers & { counted_cash: number; difference: number; late_cash?: number; corrected_difference?: number } };

const n = (v: unknown) => Number(v ?? 0);

/** تقفيل الوردية: الكاش المفروض في الدرج مقابل اللي اتعدّ، والعجز أو الزيادة */
export function ShiftPanel({ slug, open, closed }: {
  slug: string;
  open: { id: string; openedAt: string; numbers: ShiftNumbers } | null;
  closed: ClosedShift[];
}) {
  // النتيجة هنا (مش جوه الوردية) عشان تفضل ظاهرة بعد ما الصفحة تتحدث والوردية تختفي
  const [result, setResult] = useState<number | null>(null);
  return (
    <div className="grid gap-4">
      {result !== null ? (
        <section className="grid place-items-center gap-3 rounded-[var(--radius-card)] border border-line bg-card p-6 text-center shadow-[var(--shadow-card)]">
          <CircleCheck className="size-12 text-good" />
          <h1 className="font-display text-xl font-bold">الوردية اتقفلت</h1>
          <Diff value={result} />
          <Button variant="secondary" size="lg" className="mt-2 w-full max-w-xs" onClick={() => setResult(null)}>تمام</Button>
        </section>
      ) : open ? <OpenShift slug={slug} shift={open} onClosed={setResult} /> : <StartShift slug={slug} />}
      {closed.length ? (
        <section className="grid gap-2">
          <h2 className="px-1 font-display text-lg font-bold">آخر الورديات</h2>
          <ul className="grid gap-2">
            {closed.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{riyadhTime(s.openedAt)} ← {riyadhTime(s.closedAt, false)}</p>
                  <p className="text-xs text-ink-3">المفروض <span className="num">{money(n(s.summary?.expected_cash))}</span> · اتعدّ <span className="num">{money(n(s.summary?.counted_cash))}</span></p>
                  {n(s.summary?.late_cash) ? (
                    <p className="text-xs font-semibold text-amber-900">كاش اترفع بعد التقفيل <span className="num">{money(n(s.summary?.late_cash))}</span> ومحسوب في الفرق</p>
                  ) : null}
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

function StartShift({ slug }: { slug: string }) {
  const [opening, setOpening] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-4 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]"
      onSubmit={(e) => { e.preventDefault(); start(async () => { setError(null); const r = await openShift(slug, opening || "0"); if (r.error) setError(r.error); }); }}>
      <div className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-muted text-ink-3"><Lock className="size-6" /></span>
        <div>
          <h1 className="font-display text-xl font-bold">الوردية مقفولة</h1>
          <p className="text-sm text-ink-3">افتحها أول الشغل عشان تعرف الكاش في الآخر.</p>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="opening" className="text-base">الفكّة اللي في الدرج دلوقتي</Label>
        <Input id="opening" inputMode="decimal" dir="ltr" value={opening} onChange={(e) => setOpening(normalizeNumber(e.target.value))}
          placeholder="0" className="num h-14 text-center font-display text-2xl font-bold" />
      </div>
      <Button type="submit" size="xl" disabled={pending}>{pending ? <LoaderCircle className="animate-spin" /> : <Unlock />} افتح الوردية</Button>
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
    </form>
  );
}

function OpenShift({ slug, shift, onClosed }: { slug: string; shift: { id: string; openedAt: string; numbers: ShiftNumbers }; onClosed: (difference: number) => void }) {
  const x = shift.numbers;
  const expected = n(x?.expected_cash);
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const diff = counted === "" ? null : Math.round((Number(counted) - expected) * 100) / 100;

  const rows: [string, number][] = [
    ["فكّة أول الوردية", n(x?.opening_cash)],
    ["كاش", n(x?.cash)],
    ...(n(x?.cash_refunds) ? [["مرتجع كاش", -n(x?.cash_refunds)] as [string, number]] : []),
    ...(n(x?.cash_corrections) ? [["تصحيح طريقة الدفع", n(x?.cash_corrections)] as [string, number]] : []),
  ];

  return (
    <div className="grid gap-4">
      <section className="grid gap-4 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-sky-50 text-sky-700"><Wallet className="size-6" /></span>
          <div className="flex-1">
            <p className="text-sm text-ink-3">الكاش المفروض في الدرج</p>
            <p className="num font-display text-3xl font-bold">{money(expected)} <small className="text-base font-normal text-ink-3">ر.س</small></p>
          </div>
        </div>
        <dl className="grid gap-1.5 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between"><dt className="text-ink-3">{k}</dt><dd className="num font-semibold">{v < 0 ? `−${money(-v)}` : money(v)}</dd></div>
          ))}
          <div className="my-1 border-t border-line" />
          <div className="flex justify-between"><dt className="text-ink-3">شبكة</dt><dd className="num font-semibold">{money(n(x?.card))}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-3">تحويل</dt><dd className="num font-semibold">{money(n(x?.transfer))}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-3">طلبات مدفوعة</dt><dd className="num font-semibold">{n(x?.paid_count)}</dd></div>
        </dl>
        <p className="text-xs text-ink-3">مفتوحة من {riyadhTime(shift.openedAt)}</p>
      </section>

      {n(x?.unpaid_count) > 0 ? (
        <p className="flex items-center gap-2 rounded-2xl bg-amber-100 p-3.5 text-sm font-semibold text-amber-900">
          <TriangleAlert className="size-5 shrink-0" />
          <span className="flex-1">فيه <span className="num">{n(x?.unpaid_count)}</span> طلب لسه ما اتدفعش (<span className="num">{money(n(x?.unpaid_total))}</span> ر.س). خلّصهم قبل التقفيل.</span>
        </p>
      ) : null}

      <form className="grid gap-4 rounded-[var(--radius-card)] border-2 border-sky-200 bg-sky-50/50 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            const r = await closeShift(slug, shift.id, counted, note);
            if (r.error) setError(r.error);
            else onClosed(r.difference ?? 0);
          });
        }}>
        <h2 className="font-display text-lg font-bold">قفّل الوردية</h2>
        <div className="grid gap-2">
          <Label htmlFor="counted" className="text-base">عدّيت كام كاش في الدرج؟</Label>
          <Input id="counted" inputMode="decimal" dir="ltr" value={counted} onChange={(e) => setCounted(normalizeNumber(e.target.value))}
            placeholder="0" className="num h-14 text-center font-display text-2xl font-bold" />
        </div>
        <AnimatePresence initial={false}>
          {diff !== null ? (
            <motion.div key="diff" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="grid gap-3 overflow-hidden">
              <Diff value={diff} />
              {diff !== 0 ? (
                <Input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder="إيه السبب؟ (اختياري)" aria-label="سبب الفرق" />
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
        <Button type="submit" size="xl" disabled={pending || counted === ""}>
          {pending ? <LoaderCircle className="animate-spin" /> : <Lock />} قفّل الوردية
        </Button>
        {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
      </form>
    </div>
  );
}

/** الفرق: صفر = مظبوط · سالب = عجز · موجب = زيادة */
function Diff({ value, small }: { value: number; small?: boolean }) {
  const tone = value === 0 ? "bg-good-bg text-good" : value < 0 ? "bg-bad-bg text-bad" : "bg-amber-100 text-amber-900";
  const text = value === 0 ? "مظبوط" : value < 0 ? "عجز" : "زيادة";
  return (
    <span className={cn("num inline-flex items-center justify-center gap-1.5 rounded-full font-bold", tone, small ? "shrink-0 px-2.5 py-1 text-xs" : "px-4 py-2 text-base")}>
      {text}{value !== 0 ? ` ${money(Math.abs(value))} ر.س` : ""}
    </span>
  );
}
