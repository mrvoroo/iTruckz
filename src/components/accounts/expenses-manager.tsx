"use client";

import { useState, useTransition } from "react";
import { Fuel, Flame, Zap, MapPin, Users, Package, Wrench, CircleEllipsis, LoaderCircle, Plus, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveExpense, deleteExpense } from "@/app/t/[slug]/accounts-actions";
import { EXPENSE_CATEGORIES, normalizeNumber, type ExpenseCategory } from "@/lib/validation";
import { EXPENSE_LABEL, money } from "@/components/orders/labels";

export type Expense = { id: string; category: string; amount: number; note: string | null; spentOn: string; truckId: string | null; drawer: boolean };

const ICON: Record<ExpenseCategory, typeof Fuel> = {
  fuel: Fuel, gas: Flame, generator: Zap, location: MapPin, salaries: Users, supplies: Package, maintenance: Wrench, other: CircleEllipsis,
};

const dayLabel = (d: string) =>
  new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${d}T00:00:00Z`));

export function ExpensesManager({ slug, today, trucks, expenses }: { slug: string; today: string; trucks: { id: string; name: string }[]; expenses: Expense[] }) {
  const [adding, setAdding] = useState(expenses.length === 0);
  const [category, setCategory] = useState<ExpenseCategory | null>(null);
  const [amount, setAmount] = useState("");
  const [truckId, setTruckId] = useState<string | null>(trucks.length === 1 ? trucks[0].id : null);
  const [spentOn, setSpentOn] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const days = [...new Set(expenses.map((e) => e.spentOn))];
  const truckName = (id: string | null) => (id ? trucks.find((t) => t.id === id)?.name ?? "" : "عام");

  const reset = () => { setCategory(null); setAmount(""); setNote(""); setSpentOn(today); };

  return (
    <div className="grid gap-4">
      <section className="flex items-center justify-between rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]">
        <div>
          <p className="text-sm text-ink-3">مصاريف الشهر ده</p>
          <p className="num font-display text-3xl font-bold">{money(total)} <small className="text-base font-normal text-ink-3">ر.س</small></p>
        </div>
        {!adding ? <Button size="lg" onClick={() => setAdding(true)}><Plus /> مصروف</Button> : null}
      </section>

      {adding ? (
        <form className="grid gap-4 rounded-2xl border-2 border-sky-200 bg-sky-50/50 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              setError(null);
              const r = await saveExpense(slug, { category, amount, truckId, spentOn, note });
              if (r.error) setError(r.error);
              else { reset(); setAdding(false); }
            });
          }}>
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold">مصروف جديد</h3>
            {expenses.length ? <Button type="button" size="icon" variant="ghost" aria-label="إلغاء" onClick={() => setAdding(false)}><X /></Button> : null}
          </div>
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="البند">
            {EXPENSE_CATEGORIES.map((c) => {
              const Icon = ICON[c];
              return (
                <button key={c} type="button" role="radio" aria-checked={category === c} onClick={() => setCategory(c)}
                  className={cn("grid place-items-center gap-1 rounded-xl border-2 py-2.5 text-xs font-semibold transition-colors",
                    category === c ? "border-sky-600 bg-sky-50 text-sky-800" : "border-line bg-card text-ink-2")}>
                  <Icon className="size-5" /> {EXPENSE_LABEL[c]}
                </button>
              );
            })}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ex-amount" className="text-base">المبلغ</Label>
            <Input id="ex-amount" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(normalizeNumber(e.target.value))}
              placeholder="0" className="num h-14 text-center font-display text-2xl font-bold" />
          </div>
          {trucks.length > 1 ? (
            <div className="grid gap-2">
              <span className="text-base font-semibold">على أنهي عربة؟</span>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="العربة">
                {[{ id: null, name: "عام" }, ...trucks].map((t) => (
                  <button key={t.id ?? "all"} type="button" role="radio" aria-checked={truckId === t.id} onClick={() => setTruckId(t.id)}
                    className={cn("h-10 rounded-full border-2 px-4 text-sm font-semibold", truckId === t.id ? "border-sky-600 bg-sky-50 text-sky-800" : "border-line bg-card text-ink-2")}>
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="ex-day">اليوم</Label>
              <Input id="ex-day" type="date" value={spentOn} max={today} onChange={(e) => setSpentOn(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ex-note">ملاحظة</Label>
              <Input id="ex-note" value={note} onChange={(e) => setNote(e.target.value.slice(0, 100))} placeholder="اختياري" />
            </div>
          </div>
          <Button type="submit" size="xl" disabled={pending || !category || !Number(amount)}>
            {pending ? <LoaderCircle className="animate-spin" /> : null} حفظ
          </Button>
          {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
        </form>
      ) : null}

      {days.map((d) => (
        <section key={d} className="grid gap-2">
          <h2 className="px-1 text-sm font-semibold text-ink-3">{d === today ? "النهارده" : dayLabel(d)}</h2>
          <ul className="grid gap-2">
            {expenses.filter((e) => e.spentOn === d).map((e) => {
              const Icon = ICON[e.category as ExpenseCategory] ?? CircleEllipsis;
              return (
                <li key={e.id} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700"><Icon className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{EXPENSE_LABEL[e.category] ?? e.category}{trucks.length > 1 ? <span className="ms-2 text-xs font-normal text-ink-3">{truckName(e.truckId)}</span> : null}</p>
                    {e.drawer ? <p className="text-xs font-semibold text-sky-700">من درج الوردية</p> : null}
                    {e.note ? <p className="truncate text-sm text-ink-3">{e.note}</p> : null}
                  </div>
                  <span className="num shrink-0 font-display text-lg font-bold">{money(e.amount)}</span>
                  {!e.drawer ? <Button size="icon" variant="ghost" aria-label={`امسح ${EXPENSE_LABEL[e.category] ?? ""}`} disabled={pending}
                    onClick={() => { if (window.confirm("تمسح المصروف ده؟")) start(async () => { const r = await deleteExpense(slug, e.id); setError(r.error ?? null); }); }}>
                    <Trash2 className="text-bad" />
                  </Button> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!adding && error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
    </div>
  );
}
