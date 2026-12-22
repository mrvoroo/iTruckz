"use client";

import { useState, useTransition } from "react";
import { ChevronDown, LoaderCircle, Minus, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Choice } from "@/components/kit";
import { ErrorNote } from "@/components/error-note";
import { saveStockItem } from "@/app/t/[slug]/stock-actions";
import { safely } from "@/lib/safely";
import { whole } from "./stock-moves";
import type { MenuLinks, StockItem, Usage } from "./types";

const IDEAS = ["أكواب", "خبز برجر", "لحم", "علب", "موية", "كراتين تغليف"];
type Picked = Record<string, { qty: number; instead: string | null }>;

export function StockItemForm({ slug, item, others, menu, onDone, onClose }: { slug: string; item: StockItem | null; others: StockItem[]; menu: MenuLinks; onDone: (name: string) => void; onClose: (() => void) | null }) {
  const [name, setName] = useState(item?.name ?? "");
  const [packSize, setPackSize] = useState(item ? String(item.packSize) : "");
  const [lowAt, setLowAt] = useState(item?.lowAt ? String(item.lowAt) : "");
  const [products, setProducts] = useState<Picked>(() => pick(item?.usage ?? [], "productId"));
  const [options, setOptions] = useState<Picked>(() => pick(item?.usage ?? [], "optionId"));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ideas = IDEAS.filter((x) => !others.some((o) => o.name === x));
  const usage: Usage[] = [
    ...Object.entries(products).map(([id, v]) => ({ productId: id, optionId: null, qty: v.qty, instead: null })),
    ...Object.entries(options).map(([id, v]) => ({ productId: null, optionId: id, qty: v.qty, instead: v.instead })),
  ].filter((u) => u.qty > 0);

  return (
    <form className="grid gap-5 rounded-[var(--radius-card)] bg-card p-5 shadow-[var(--shadow-card)] ring-1 ring-line/70"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = await safely(saveStockItem(slug, { id: item?.id ?? null, name, packSize: packSize || "1", lowAt: lowAt || "0", packPrice: item?.packPrice ?? null, usage }));
          if (r.error) setError(r.error);
          else onDone(name.trim());
        });
      }}>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-bold">{item ? `عدّل «${item.name}»` : "صنف نعدّه"}</h2>
        {onClose ? <Button type="button" size="icon" variant="ghost" className="-me-2" aria-label="إلغاء" onClick={onClose}><X /></Button> : null}
      </div>

      <div className="grid gap-2">
        <Label htmlFor="si-name" className="text-base">وش اسمه؟</Label>
        <Input id="si-name" value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder="مثال: أكواب" className="h-14 text-lg" />
        {!item && name === "" ? <div className="flex flex-wrap gap-2">{ideas.map((x) => <Choice key={x} on={false} role="checkbox" onClick={() => setName(x)}>{x}</Choice>)}</div> : null}
      </div>

      <div className="grid grid-cols-2 items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="si-pack">الباكيت فيه كم حبة؟</Label>
          <Input id="si-pack" inputMode="numeric" dir="ltr" value={packSize} onChange={(e) => setPackSize(whole(e.target.value))} placeholder="1" className="num h-14 text-center text-xl font-bold" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="si-low">نبّهني إذا بقى</Label>
          <Input id="si-low" inputMode="numeric" dir="ltr" value={lowAt} onChange={(e) => setLowAt(whole(e.target.value))} placeholder="اختياري" className="num h-14 text-center text-xl font-bold" />
        </div>
      </div>

      <fieldset className="grid gap-1">
        <legend className="mb-1 text-base font-semibold">كم ينقص منه مع كل بيعة؟</legend>
        <ul className="grid divide-y divide-line">
          {menu.products.map((p) => <UsageRow key={p.id} name={p.name} value={products[p.id]?.qty ?? 0} onChange={(qty) => setProducts({ ...products, [p.id]: { qty, instead: null } })} />)}
        </ul>
      </fieldset>

      {menu.groups.length ? (
        <details className="group rounded-2xl bg-muted" open={Object.values(options).some((o) => o.qty > 0)}>
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-4 font-semibold [&::-webkit-details-marker]:hidden">
            يتغيّر مع الحجم أو الإضافة؟ <ChevronDown aria-hidden className="ms-auto size-5 text-ink-3 transition-transform group-open:rotate-180" />
          </summary>
          <div className="grid gap-4 px-4 pb-4">
            {menu.groups.map((g) => (
              <div key={g.id} className="grid gap-1">
                <p className="text-sm font-bold text-ink-2">{g.name}</p>
                <ul className="grid divide-y divide-line">
                  {g.options.map((o) => {
                    const v = options[o.id] ?? { qty: 0, instead: null };
                    return (
                      <UsageRow key={o.id} name={o.name} value={v.qty} onChange={(qty) => setOptions({ ...options, [o.id]: { ...v, qty } })}>
                        {v.qty > 0 && others.length ? (
                          <div className="flex w-full flex-wrap gap-2 pb-2" role="radiogroup" aria-label={`${o.name}: زيادة أو بدل`}>
                            <Choice on={v.instead === null} onClick={() => setOptions({ ...options, [o.id]: { ...v, instead: null } })}>زيادة</Choice>
                            {others.map((x) => <Choice key={x.id} on={v.instead === x.id} onClick={() => setOptions({ ...options, [o.id]: { ...v, instead: x.id } })}>بدل «{x.name}»</Choice>)}
                          </div>
                        ) : null}
                      </UsageRow>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </details>
      ) : null}

      <Button type="submit" size="xl" disabled={pending || !name.trim() || usage.length === 0}>{pending ? <LoaderCircle className="animate-spin" /> : null} احفظ</Button>
      {error ? <ErrorNote text={error} /> : null}
    </form>
  );
}

/** اللي مربوط بمنتج موقوف يفضل محفوظ زي ما هو: ما يظهر في القائمة، لكن يرجع ينحفظ */
function pick(usage: Usage[], key: "productId" | "optionId"): Picked {
  return Object.fromEntries(usage.filter((u) => u[key]).map((u) => [u[key] as string, { qty: u.qty, instead: u.instead }]));
}

function UsageRow({ name, value, onChange, children }: { name: string; value: number; onChange: (qty: number) => void; children?: React.ReactNode }) {
  return (
    <li className="flex min-h-14 flex-wrap items-center gap-2 py-1">
      <span className={cn("min-w-0 flex-1 leading-snug", value > 0 && "font-semibold")}>{name}</span>
      {value > 0 ? (
        <>
          <Button type="button" size="icon" variant="outline" aria-label={`${name}: قلّل`} onClick={() => onChange(value - 1)}><Minus /></Button>
          <span className="num w-7 text-center font-display text-xl font-bold" aria-live="polite">{value}</span>
        </>
      ) : null}
      <Button type="button" size="icon" variant="outline" aria-label={`${name}: زوّد`} disabled={value >= 99} onClick={() => onChange(value + 1)}><Plus /></Button>
      {children}
    </li>
  );
}
