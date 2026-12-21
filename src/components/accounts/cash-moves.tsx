"use client";

import { useState, useTransition } from "react";
import { Coins, HandCoins, LoaderCircle, Receipt, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addCashMovement, handover, voidMovement } from "@/app/t/[slug]/accounts-actions";
import { EXPENSE_CATEGORIES, normalizeNumber, type ExpenseCategory } from "@/lib/validation";
import { EXPENSE_LABEL, money, riyadhTime } from "@/components/orders/labels";

export type MoveKind = "expense" | "in" | "handover";
export type Receiver = { id: string; name: string };
export type Movement = {
  id: string; kind: MoveKind; amount: number; category: string | null; note: string | null;
  by: string; receivedBy: string | null; at: string; voided: boolean; reversal: boolean;
};

const MOVE: Record<MoveKind, { label: string; title: string; icon: typeof Coins }> = {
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
              className={cn("flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border-2 bg-card px-2 text-sm font-semibold transition-colors",
                kind === k ? "border-sky-600 text-sky-800" : "border-line text-ink-2")}>
              <Icon className="size-5" /> {MOVE[k].label}
            </button>
          );
        })}
      </div>
      {kind ? <MoveForm key={kind} slug={slug} shiftId={shiftId} kind={kind} manager={manager} receivers={receivers}
        onDone={() => { setSaved(`تسجّل: ${MOVE[kind].title}`); setKind(null); }} /> : null}
      {saved ? <p role="status" className="rounded-2xl bg-good-bg p-3 text-center text-sm font-semibold text-good">{saved}</p> : null}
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
    return <p className="rounded-2xl bg-amber-100 p-4 text-sm font-semibold text-amber-900">ما فيه مدير له رمز على الجهاز. خلّ المالك يسجل الاستلام من جواله: الوردية، ثم «تسليم كاش».</p>;
  }
  const ready = amount !== "" && (kind !== "expense" || (category !== null && (manager || note.trim() !== ""))) && (!withPin || (receiver !== null && pin.length === 4));

  return (
    <form className="grid gap-4 rounded-2xl border-2 border-sky-200 bg-sky-50/50 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = kind === "handover"
            ? await handover(slug, { shiftId, amount, receiverId: withPin ? receiver : null, pin, note })
            : await addCashMovement(slug, { shiftId, kind, amount, category, note });
          setPin("");
          if (r.error) setError(r.error);
          else onDone();
        });
      }}>
      <h3 className="font-display text-lg font-bold">{MOVE[kind].title}</h3>
      {kind === "expense" ? (
        <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="نوع المصروف">
          {EXPENSE_CATEGORIES.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={category === c} onClick={() => setCategory(c)}
              className={cn("min-h-11 rounded-xl border-2 bg-card px-1 text-xs font-semibold", category === c ? "border-sky-600 text-sky-800" : "border-line text-ink-2")}>
              {EXPENSE_LABEL[c]}
            </button>
          ))}
        </div>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor="mv-amount" className="text-base">المبلغ</Label>
        <Input id="mv-amount" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(normalizeNumber(e.target.value))}
          placeholder="0" className="num h-14 text-center font-display text-2xl font-bold" />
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
              <button key={r.id} type="button" role="radio" aria-checked={receiver === r.id} onClick={() => setReceiver(r.id)}
                className={cn("h-11 rounded-full border-2 bg-card px-4 text-sm font-semibold", receiver === r.id ? "border-sky-600 text-sky-800" : "border-line text-ink-2")}>{r.name}</button>
            ))}
          </div>
          <Label htmlFor="mv-pin">المستلم يعدّ المبلغ ويكتب رمزه</Label>
          <Input id="mv-pin" type="password" inputMode="numeric" autoComplete="off" dir="ltr" maxLength={4} value={pin}
            onChange={(e) => setPin(normalizeNumber(e.target.value).replace(/\D/g, "").slice(0, 4))} placeholder="••••" className="num h-14 text-center text-2xl tracking-[.5em]" />
        </div>
      ) : kind === "handover" ? <p className="text-sm text-ink-3">بيتسجل إنك إنت اللي استلمت المبلغ.</p> : null}
      <Button type="submit" size="xl" disabled={pending || !ready}>{pending ? <LoaderCircle className="animate-spin" /> : null} {kind === "handover" && manager ? "استلمت المبلغ" : "سجّل"}</Button>
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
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
    <ul className="grid gap-2">
      {items.map((m) => (
        <li key={m.id} className="grid gap-2 rounded-2xl border border-line bg-card p-3.5">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className={cn("text-sm font-semibold", m.voided && "text-ink-3 line-through")}>
                {m.reversal ? "تراجع: " : ""}{MOVE[m.kind].title}{m.category ? ` · ${EXPENSE_LABEL[m.category] ?? ""}` : ""}
              </p>
              <p className="text-xs text-ink-3">{m.by}{m.receivedBy && m.receivedBy !== m.by ? ` سلّم ${m.receivedBy}` : ""} · {riyadhTime(m.at, false)}{m.note ? ` · ${m.note}` : ""}</p>
            </div>
            <span className={cn("num shrink-0 font-display text-lg font-bold", m.voided && "text-ink-3 line-through")}>{money(Math.abs(m.amount))}</span>
            {manager && canVoid && !m.voided && !m.reversal ? (
              <Button type="button" size="icon" variant="ghost" aria-label="تراجع عن الحركة" onClick={() => { setError(null); setReason(""); setVoiding(voiding === m.id ? null : m.id); }}><Undo2 /></Button>
            ) : null}
          </div>
          {voiding === m.id ? (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await voidMovement(slug, m.id, reason); setError(r.error ?? null); if (!r.error) setVoiding(null); }); }}>
              <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} placeholder="سبب التراجع" aria-label="سبب التراجع" />
              <Button type="submit" variant="destructive" disabled={pending || !reason.trim()}>تراجع</Button>
            </form>
          ) : null}
          {voiding === m.id && error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
        </li>
      ))}
    </ul>
  );
}
