"use client";

import { useState, useTransition } from "react";
import { CircleCheck, LoaderCircle, ShoppingBasket, Trash2, WifiOff, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Choice, Notice } from "@/components/kit";
import { ErrorNote } from "@/components/error-note";
import { buyStock, wasteStock } from "@/app/t/[slug]/stock-actions";
import { useOnline } from "@/hooks/use-offline";
import { normalizeNumber } from "@/lib/validation";
import { safely } from "@/lib/safely";
import type { CountItem } from "./types";

export const whole = (s: string) => normalizeNumber(s).split(".")[0].slice(0, 6);

type Kind = "buy" | "waste";
const MOVE: Record<Kind, { label: string; icon: LucideIcon; done: string }> = {
  buy: { label: "اشتريت بضاعة", icon: ShoppingBasket, done: "تسجّل الشراء" },
  waste: { label: "شي تلف", icon: Trash2, done: "تسجّل التالف" },
};
const REASONS = ["انكسر", "خرب", "انكب", "ضيافة"];

/** drawer: "only" = من درج الوردية (شاشة الوردية)، "ask" = المدير يختار، "none" = ما فيه وردية مفتوحة */
export function StockMoves({ slug, truckId, items, drawer }: { slug: string; truckId: string; items: CountItem[]; drawer: "only" | "ask" | "none" }) {
  const [kind, setKind] = useState<Kind | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(MOVE) as Kind[]).map((k) => {
          const Icon = MOVE[k].icon;
          return (
            <button key={k} type="button" aria-expanded={kind === k} onClick={() => { setSaved(null); setKind(kind === k ? null : k); }}
              className={cn("flex min-h-16 items-center justify-center gap-2 rounded-[var(--radius-card)] px-2 font-semibold shadow-[var(--shadow-card)] ring-1 transition-[transform,background-color] duration-150 active:scale-[0.97]",
                kind === k ? "bg-sky-700 text-white ring-sky-700" : "bg-card ring-line/70 hover:bg-sky-50")}>
              <Icon aria-hidden className={cn("size-6", kind !== k && "text-sky-700")} strokeWidth={1.9} /> {MOVE[k].label}
            </button>
          );
        })}
      </div>
      {kind ? <MoveForm key={kind} kind={kind} slug={slug} truckId={truckId} items={items} drawer={drawer} onDone={() => { setSaved(MOVE[kind].done); setKind(null); }} /> : null}
      {saved ? <Notice tone="good" icon={CircleCheck} role="status">{saved}</Notice> : null}
    </div>
  );
}

function MoveForm({ kind, slug, truckId, items, drawer, onDone }: { kind: Kind; slug: string; truckId: string; items: CountItem[]; drawer: "only" | "ask" | "none"; onDone: () => void }) {
  const [id] = useState(() => crypto.randomUUID() as string); // دوستين أو إعادة بعد ما النت قطع = حركة وحدة
  const [itemId, setItemId] = useState<string | null>(items.length === 1 ? items[0].id : null);
  const [count, setCount] = useState("");
  const [amount, setAmount] = useState("");
  const [fromDrawer, setFromDrawer] = useState(drawer === "only" ? true : drawer === "none" ? false : null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const online = useOnline();
  const item = items.find((i) => i.id === itemId);
  const packs = kind === "buy" && item && item.packSize > 1;
  const ready = online && item && Number(count) > 0 && (kind === "buy" ? Number(amount) > 0 && fromDrawer !== null : reason.trim() !== "");

  return (
    <form className="grid gap-4 rounded-[var(--radius-card)] bg-card p-5 shadow-[var(--shadow-card)] ring-2 ring-sky-700"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = kind === "buy"
            ? await safely(buyStock(slug, { id, truckId, itemId, packs: count, amount, drawer: fromDrawer }))
            : await safely(wasteStock(slug, { id, truckId, itemId, qty: count, reason }));
          if (r.error) setError(r.error);
          else onDone();
        });
      }}>
      <div className="grid gap-2">
        <span className="font-semibold">{kind === "buy" ? "وش اشتريت؟" : "وش اللي تلف؟"}</span>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="الصنف">
          {items.map((i) => <Choice key={i.id} on={itemId === i.id} onClick={() => setItemId(i.id)}>{i.name}</Choice>)}
        </div>
      </div>
      <div className={cn("grid items-end gap-3", kind === "buy" && "grid-cols-2")}>
        <div className="grid gap-2">
          <Label htmlFor="st-count" className="text-base">{packs ? "كم باكيت؟" : "كم حبة؟"}</Label>
          <Input id="st-count" inputMode="numeric" dir="ltr" value={count} onChange={(e) => setCount(whole(e.target.value))} placeholder="0" className="num h-16 text-center font-display text-3xl font-bold" />
        </div>
        {kind === "buy" ? (
          <div className="grid gap-2">
            <Label htmlFor="st-amount" className="text-base">كم دفعت؟ <span className="font-normal text-ink-3">ر.س</span></Label>
            <Input id="st-amount" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(normalizeNumber(e.target.value))} placeholder="0" className="num h-16 text-center font-display text-3xl font-bold" />
          </div>
        ) : null}
      </div>
      {packs ? <p className="text-sm text-ink-3">الباكيت فيه <span className="num">{item.packSize}</span> حبة{Number(count) > 0 ? <>، يعني دخل عليك <b className="num text-ink-2">{Number(count) * item.packSize}</b> حبة</> : null}.</p> : null}
      {kind === "buy" && drawer === "ask" ? (
        <div className="grid gap-2">
          <span className="font-semibold">من وين دفعت؟</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="من وين دفعت">
            <Choice on={fromDrawer === false} onClick={() => setFromDrawer(false)}>من جيبي أو البنك</Choice>
            <Choice on={fromDrawer === true} onClick={() => setFromDrawer(true)}>من درج الوردية</Choice>
          </div>
        </div>
      ) : null}
      {kind === "buy" ? <p className="text-sm text-ink-3">{fromDrawer ? "ينكتب مصروف من الدرج لحاله، لا تسجّله مرتين." : "ينكتب في المصاريف لحاله، لا تسجّله مرتين."}</p> : (
        <div className="grid gap-2">
          <span className="font-semibold">وش السبب؟</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="السبب">
            {REASONS.map((r) => <Choice key={r} on={reason === r} onClick={() => setReason(r)}>{r}</Choice>)}
          </div>
          <Input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} aria-label="سبب التلف" placeholder="أو اكتبه بكلمتين" />
        </div>
      )}
      <Button type="submit" size="xl" disabled={pending || !ready}>{pending ? <LoaderCircle className="animate-spin" /> : null} سجّل</Button>
      {!online ? <Notice tone="warn" icon={WifiOff}>هذي تحتاج نت. البيع شغّال عادي، وسجّلها أول ما يرجع النت.</Notice> : null}
      {error ? <ErrorNote text={error} /> : null}
    </form>
  );
}
