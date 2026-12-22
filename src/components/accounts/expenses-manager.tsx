"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveExpense, deleteExpense } from "@/app/t/[slug]/accounts-actions";
import { normalizeNumber, type ExpenseCategory } from "@/lib/validation";
import { EXPENSE_LABEL, money } from "@/components/orders/labels";
import { Choice, IconTile, NightPanel, listCard } from "@/components/kit";
import { CategoryPicker } from "./category-picker";
import { expenseIcon } from "./expense-icons";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

export type Expense = { id: string; category: string; amount: number; note: string | null; spentOn: string; truckId: string | null; drawer: boolean; stock: boolean };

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
    <div className="grid min-w-0 gap-5">
      <NightPanel label="مصاريف الشهر">
        <div>
          <h2 className="text-night-ink-2">مصاريف هذا الشهر</h2>
          <p className="mt-1 flex items-baseline gap-2 font-display text-5xl font-bold leading-none tracking-tight">
            <span className="num">{money(total)}</span> <span className="text-xl font-semibold text-night-ink-2">ر.س</span>
          </p>
        </div>
        {!adding ? <Button size="xl" className="bg-white text-night-900 hover:bg-white/90" onClick={() => setAdding(true)}><Plus /> سجّل مصروف</Button> : null}
      </NightPanel>

      {adding ? (
        <form className="grid gap-4 rounded-[var(--radius-card)] bg-card p-5 shadow-[var(--shadow-card)] ring-1 ring-line/70"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              setError(null);
              const r = await safely(saveExpense(slug, { category, amount, truckId, spentOn, note }));
              if (r.error) setError(r.error);
              else { reset(); setAdding(false); }
            });
          }}>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">مصروف جديد</h2>
            {expenses.length ? <Button type="button" size="icon" variant="ghost" className="-me-2" aria-label="إلغاء" onClick={() => setAdding(false)}><X /></Button> : null}
          </div>
          <CategoryPicker value={category} onChange={setCategory} />
          <div className="grid gap-2">
            <Label htmlFor="ex-amount" className="text-base">المبلغ</Label>
            <Input id="ex-amount" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(normalizeNumber(e.target.value))}
              placeholder="0" className="num h-16 text-center font-display text-3xl font-bold" />
          </div>
          {trucks.length > 1 ? (
            <div className="grid gap-2">
              <span className="font-semibold">على أي عربة؟</span>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="العربة">
                {[{ id: null, name: "عام" }, ...trucks].map((t) => (
                  <Choice key={t.id ?? "all"} on={truckId === t.id} onClick={() => setTruckId(t.id)}>{t.name}</Choice>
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
            {pending ? <LoaderCircle className="animate-spin" /> : null} احفظ المصروف
          </Button>
          {error ? <ErrorNote text={error} /> : null}
        </form>
      ) : null}

      {days.map((d) => (
        <section key={d} className="grid gap-2">
          <h2 className="px-1 font-display text-lg font-bold">{d === today ? "اليوم" : dayLabel(d)}</h2>
          <ul className={listCard}>
            {expenses.filter((e) => e.spentOn === d).map((e) => (
              <li key={e.id} className="flex min-h-18 items-center gap-3 px-4 py-3">
                <IconTile icon={expenseIcon(e.category)} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">{e.stock ? "شراء بضاعة" : EXPENSE_LABEL[e.category] ?? e.category}</p>
                  <p className="text-sm leading-snug text-ink-3">{[trucks.length > 1 ? truckName(e.truckId) : null, e.drawer ? "من درج الوردية" : null, e.note].filter(Boolean).join(" · ")}</p>
                </div>
                <span className="num shrink-0 font-display text-lg font-bold">{money(e.amount)}</span>
                {!e.drawer ? <Button size="icon" variant="ghost" className="-me-2 text-ink-3 hover:text-bad" aria-label={`امسح ${EXPENSE_LABEL[e.category] ?? ""}`} disabled={pending}
                  onClick={() => { if (window.confirm(e.stock ? "تمسح هذا الشراء؟ البضاعة اللي دخلت معه بتنقص." : "تمسح هذا المصروف؟")) start(async () => { const r = await safely(deleteExpense(slug, e.id)); setError(r.error ?? null); }); }}>
                  <Trash2 />
                </Button> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!adding && error ? <ErrorNote text={error} /> : null}
    </div>
  );
}
