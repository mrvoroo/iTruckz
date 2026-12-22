"use client";

import { useState, useTransition } from "react";
import { CircleAlert, LoaderCircle, Minus, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Choice, Notice, listCard } from "@/components/kit";
import { editOrder } from "@/app/t/[slug]/order-actions";
import { sar, toHalalas } from "@/lib/halalas";
import { addLine, defaultOptions, needsChoice, optionNames, unitHalalas, type CartLine, type MenuCategory, type MenuProduct } from "@/lib/menu";
import { OptionsSheet } from "./options-sheet";
import { ProductGrid } from "./product-grid";
import type { OrderItem } from "./order-lines";
import { ErrorNote } from "@/components/error-note";

const REASONS = ["العميل غيّر رأيه", "انكتب غلط", "خلص الصنف"];

/** تعديل طلب ما اندفع: نقلّل الموجود أو نضيف جديد، والمطبخ يشوف الفرق */
export function EditOrderSheet({ slug, order, menu, onClose }: {
  slug: string; order: { id: string; number: number; prepared: boolean; items: OrderItem[]; discount: number };
  menu: { categories: MenuCategory[]; products: MenuProduct[] }; onClose: () => void;
}) {
  const [left, setLeft] = useState<Record<string, number>>({}); // الكمية الجديدة للأصناف الموجودة
  const [added, setAdded] = useState<CartLine[]>([]);
  const [choosing, setChoosing] = useState<MenuProduct | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const add = (p: MenuProduct, options: string[], qty = 1) => setAdded((ls) => addLine(ls, { id: crypto.randomUUID(), productId: p.id, qty, options, note: "" }));
  const lines = added.flatMap((l) => { const p = menu.products.find((x) => x.id === l.productId); return p ? [{ ...l, p }] : []; });
  // الموجود المتغيّر بس. لو جهاز ثاني قلّله قبلنا ما نرجّعه
  const removed = order.items.filter((i) => (left[i.id] ?? i.qty) < i.qty);
  const subtotal = order.items.reduce((s, i) => s + toHalalas(i.price) * Math.min(i.qty, left[i.id] ?? i.qty), 0) + lines.reduce((s, l) => s + unitHalalas(l.p, l.options) * l.qty, 0);
  const empty = lines.length === 0 && order.items.every((i) => (left[i.id] ?? i.qty) === 0);
  const needsReason = order.prepared && removed.length > 0;
  const changed = removed.length > 0 || lines.length > 0;

  const save = () => start(async () => {
    setError(null);
    const r = await editOrder(slug, order.id, {
      changes: [...removed.map((i) => ({ itemId: i.id, qty: left[i.id] })), ...lines.map((l) => ({ id: l.id, productId: l.productId, qty: l.qty, options: l.options, note: "" }))],
      reason,
    }).catch(() => ({ error: "التعديل يحتاج نت. جرّب مرة ثانية" }));
    if (r.error) setError(r.error); else onClose();
  });

  return (
    <Sheet title={<>عدّل طلب <span className="num">#{order.number}</span></>} onClose={onClose} footer={
      <div className="grid gap-2">
        {error ? <ErrorNote text={error} /> : null}
        {empty ? <Notice tone="warn" icon={CircleAlert}>ما بقى شي في الطلب. لو العميل ما يبيه، ارجع وألغِ الطلب.</Notice> : null}
        <Button type="button" size="xl" className="w-full" disabled={pending || !changed || empty || (needsReason && !reason.trim())} onClick={save}>
          {pending ? <LoaderCircle className="animate-spin" /> : null} احفظ التعديل · <span className="num">{sar(subtotal)}</span> ر.س
        </Button>
        {order.discount > 0 ? <p className="text-center text-sm text-ink-3">قبل الخصم. الخصم ينحسب من جديد بعد الحفظ.</p> : null}
      </div>
    }>
      {choosing ? <OptionsSheet product={choosing} onClose={() => setChoosing(null)} onDone={(options, qty) => { add(choosing, options, qty); setChoosing(null); }} /> : null}
      <ul className={cn(listCard, "shadow-none")}>
        {order.items.map((i) => {
          const qty = left[i.id] ?? i.qty;
          return (
            <Row key={i.id} name={i.name} detail={i.options.join("، ")} qty={qty} struck={qty === 0}
              onLess={() => setLeft({ ...left, [i.id]: qty - 1 })} onMore={qty < i.qty ? () => setLeft({ ...left, [i.id]: qty + 1 }) : null} />
          );
        })}
        {lines.map((l) => (
          <Row key={l.id} name={l.p.name} detail={optionNames(l.p, l.options).join("، ")} qty={l.qty} fresh
            onLess={() => setAdded((ls) => ls.map((x) => (x.id === l.id ? { ...x, qty: x.qty - 1 } : x)).filter((x) => x.qty > 0))}
            onMore={() => setAdded((ls) => ls.map((x) => (x.id === l.id ? { ...x, qty: Math.min(99, x.qty + 1) } : x)))} />
        ))}
      </ul>
      {needsReason ? (
        <div className="grid gap-2">
          <Input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} placeholder="ليش انشال؟ المطبخ بدأ فيه" aria-label="سبب التعديل" />
          <div className="flex flex-wrap gap-2">{REASONS.map((r) => <Choice key={r} on={reason === r} onClick={() => setReason(r)}>{r}</Choice>)}</div>
        </div>
      ) : null}
      <h3 className="font-display text-lg font-bold">أضف صنف</h3>
      <ProductGrid slug={slug} categories={menu.categories} products={menu.products} count={(id) => lines.reduce((n, l) => (l.productId === id ? n + l.qty : n), 0)}
        onPick={(p) => (needsChoice(p) ? setChoosing(p) : add(p, defaultOptions(p)))} />
    </Sheet>
  );
}

function Row({ name, detail, qty, struck, fresh, onLess, onMore }: { name: string; detail: string; qty: number; struck?: boolean; fresh?: boolean; onLess: () => void; onMore: (() => void) | null }) {
  return (
    <li className={cn("flex items-center gap-2 p-3", fresh && "bg-good-bg/60", struck && "bg-bad-bg/60")}>
      <div className="min-w-0 flex-1">
        <p className={cn("font-semibold", struck && "text-bad line-through")}>{name} {fresh ? <span className="ms-1 rounded-full bg-good-bg px-2 py-0.5 text-xs font-bold text-good">جديد</span> : null}</p>
        {detail ? <p className="text-sm text-ink-3">{detail}</p> : null}
      </div>
      <div className="flex items-center" dir="ltr">
        <Button type="button" size="icon" variant="outline" aria-label={`قلّل ${name}`} disabled={qty === 0} onClick={onLess}>{qty === 1 ? <Trash2 className="text-bad" /> : <Minus />}</Button>
        <span className="num w-9 text-center font-display text-lg font-bold">{qty}</span>
        <Button type="button" size="icon" variant="outline" aria-label={`زوّد ${name}`} disabled={!onMore} onClick={onMore ?? undefined}><Plus /></Button>
      </div>
    </li>
  );
}
