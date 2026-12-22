"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, Coins, HandCoins, LoaderCircle, Receipt, Undo2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addCashMovement, handover, voidMovement } from "@/app/t/[slug]/accounts-actions";
import { normalizeNumber, type ExpenseCategory } from "@/lib/validation";
import { EXPENSE_LABEL, money, riyadhTime } from "@/components/orders/labels";
import { Choice, IconTile, Notice, listCard } from "@/components/kit";
import { CategoryPicker } from "./category-picker";
import { expenseIcon } from "./expense-icons";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

export type MoveKind = "expense" | "in" | "handover";
export type Receiver = { id: string; name: string };
export type Movement = {
  id: string; kind: MoveKind; amount: number; category: string | null; note: string | null;
  by: string; receivedBy: string | null; at: string; voided: boolean; reversal: boolean;
};

const MOVE: Record<MoveKind, { label: string; title: string; icon: LucideIcon }> = {
  expense: { label: "مصروف", title: "مصروف من الدرج", icon: Receipt },
  in: { label: "إضافة فكّة", title: "فكّة دخلت الدرج", icon: Coins },
  handover: { label: "تسليم كاش", title: "تسليم كاش", icon: HandCoins },
};

/** حركة الدرج: ثلاث أزرار، وكل زر يفتح فورم واحد */
export function CashMoves({ slug, shiftId, manager, receivers, kinds = ["expense", "in", "handover"] }: {
  slug: string; shiftId: string; manager: boolean; receivers: Receiver[]; kinds?: MoveKind[];
}) {
  const [kind, setKind] = useState<MoveKind | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <div className={cn("grid gap-2", kinds.length > 1 && "grid-cols-3")}>
        {kinds.map((k) => {
          const Icon = MOVE[k].icon;
          return (
            <button key={k} type="button" aria-expanded={kind === k} onClick={() => { setSaved(null); setKind(kind === k ? null : k); }}
              className={cn("flex min-h-20 items-center justify-center gap-1.5 rounded-[var(--radius-card)] px-2 text-sm font-semibold shadow-[var(--shadow-card)] ring-1 transition-[transform,background-color] duration-150 active:scale-[0.97]",
                kinds.length > 1 ? "flex-col" : "min-h-14 text-base", kind === k ? "bg-sky-700 text-white ring-sky-700" : "bg-card ring-line/70 hover:bg-sky-50")}>
              <Icon aria-hidden className={cn("size-6", kind !== k && "text-sky-700")} strokeWidth={1.9} /> {MOVE[k].label}
            </button>
          );
        })}
      </div>
      {kind ? <MoveForm key={kind} slug={slug} shiftId={shiftId} kind={kind} manager={manager} receivers={receivers}
        onDone={() => { setSaved(`تسجّل: ${MOVE[kind].title}`); setKind(null); }} /> : null}
      {saved ? <Notice tone="good" icon={CircleCheck} role="status">{saved}</Notice> : null}
    </div>
  );
}

function MoveForm({ slug, shiftId, kind, manager, receivers, onDone }: {
  slug: string; shiftId: string; kind: MoveKind; manager: boolean; receivers: Receiver[]; onDone: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<ExpenseCategory | null>(null);
  const [note, setNote] = useState("");
  const [receiver, setReceiver] = useState<string | null>(receivers.length === 1 ? receivers[0].id : null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const withPin = kind === "handover" && !manager;

  if (withPin && receivers.length === 0) {
    return <Notice tone="warn" icon={CircleAlert}>ما فيه مدير له رمز على الجهاز. خلّ المالك يسجل الاستلام من جواله: الوردية، ثم «تسليم كاش».</Notice>;
  }
  const ready = amount !== "" && (kind !== "expense" || (category !== null && (manager || note.trim() !== ""))) && (!withPin || (receiver !== null && pin.length === 4));

  return (
    <form className="grid gap-4 rounded-[var(--radius-card)] bg-card p-5 shadow-[var(--shadow-card)] ring-2 ring-sky-700"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = kind === "handover"
            ? await safely(handover(slug, { shiftId, amount, receiverId: withPin ? receiver : null, pin, note }))
            : await safely(addCashMovement(slug, { shiftId, kind, amount, category, note }));
          setPin("");
          if (r.error) setError(r.error);
          else onDone();
        });
      }}>
      <h2 className="font-display text-xl font-bold">{MOVE[kind].title}</h2>
      {kind === "expense" ? (
        <CategoryPicker value={category} onChange={setCategory} />
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor="mv-amount" className="text-base">المبلغ</Label>
        <Input id="mv-amount" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(normalizeNumber(e.target.value))}
          placeholder="0" className="num h-16 text-center font-display text-3xl font-bold" />
      </div>
      {kind !== "handover" ? (
        <Input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} aria-label="ملاحظة"
          placeholder={kind === "in" ? "من وين الفكّة؟ (اختياري)" : manager ? "ملاحظة (اختياري)" : "راح في إيش؟"} />
      ) : null}
      {withPin ? (
        <div className="grid gap-3">
          <span className="font-semibold">مين استلم؟</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="المستلم">
            {receivers.map((r) => (
              <Choice key={r.id} on={receiver === r.id} onClick={() => setReceiver(r.id)}>{r.name}</Choice>
            ))}
          </div>
          <Label htmlFor="mv-pin">المستلم يعدّ المبلغ ويكتب رمزه</Label>
          <Input id="mv-pin" type="password" inputMode="numeric" autoComplete="off" dir="ltr" maxLength={4} value={pin}
            onChange={(e) => setPin(normalizeNumber(e.target.value).replace(/\D/g, "").slice(0, 4))} placeholder="••••" className="num h-14 text-center text-2xl tracking-[.5em]" />
        </div>
      ) : kind === "handover" ? <p className="text-sm text-ink-3">بينكتب إنك أنت اللي استلمت المبلغ.</p> : null}
      <Button type="submit" size="xl" disabled={pending || !ready}>{pending ? <LoaderCircle className="animate-spin" /> : null} {kind === "handover" && manager ? "استلمت المبلغ" : "سجّل"}</Button>
      {error ? <ErrorNote text={error} /> : null}
    </form>
  );
}

export function MovementList({ slug, items, manager, canVoid }: { slug: string; items: Movement[]; manager: boolean; canVoid: boolean }) {
  const [voiding, setVoiding] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!items.length) return null;
  return (
    <section className="grid gap-2">
      <h2 className="px-1 font-display text-lg font-bold">حركات الدرج</h2>
      <ul className={listCard}>
        {items.map((m) => (
          <li key={m.id} className="grid gap-2.5 px-4 py-3">
            <div className="flex min-h-12 items-center gap-3">
              <IconTile icon={m.reversal ? Undo2 : m.kind === "expense" ? expenseIcon(m.category) : MOVE[m.kind].icon} tone={m.voided || m.reversal ? "muted" : m.kind === "in" ? "good" : "info"} />
              <div className="min-w-0 flex-1">
                <p className={cn("font-semibold leading-snug", m.voided && "text-ink-3 line-through")}>
                  {m.reversal ? "تراجع: " : ""}{m.kind === "expense" && m.category ? EXPENSE_LABEL[m.category] ?? MOVE.expense.title : MOVE[m.kind].title}
                </p>
                <p className="text-sm leading-snug text-ink-3">{m.by}{m.receivedBy && m.receivedBy !== m.by ? ` سلّم ${m.receivedBy}` : ""} · {riyadhTime(m.at, false)}{m.note ? ` · ${m.note}` : ""}</p>
              </div>
              <span className={cn("num shrink-0 font-display text-lg font-bold", m.voided ? "text-ink-3 line-through" : (m.kind === "in") === (m.amount > 0) && "text-good")}>
                {(m.kind === "in") === (m.amount > 0) ? "+" : "−"}{money(Math.abs(m.amount))}
              </span>
              {manager && canVoid && !m.voided && !m.reversal ? (
                <Button type="button" size="icon" variant="ghost" className="-me-2 text-ink-3" aria-label="تراجع عن الحركة" aria-expanded={voiding === m.id} onClick={() => { setError(null); setReason(""); setVoiding(voiding === m.id ? null : m.id); }}><Undo2 /></Button>
              ) : null}
            </div>
            {voiding === m.id ? (
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await safely(voidMovement(slug, m.id, reason)); setError(r.error ?? null); if (!r.error) setVoiding(null); }); }}>
                <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} placeholder="سبب التراجع" aria-label="سبب التراجع" />
                <Button type="submit" variant="destructive" disabled={pending || !reason.trim()}>تراجع</Button>
              </form>
            ) : null}
            {voiding === m.id && error ? <ErrorNote text={error} /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
