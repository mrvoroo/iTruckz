"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/kit";
import { Sheet } from "@/components/ui/sheet";
import { sar, toHalalas } from "@/lib/halalas";
import { defaultOptions, missingGroup, toggleOption, unitHalalas, type MenuGroup, type MenuProduct } from "@/lib/menu";

/** أزرار مجموعة واحدة. الإجباري لازم يتختار، والاختياري لحد أقصاه */
export function GroupChoices({ group, value, onChange, label = true }: { group: MenuGroup; value: string[]; onChange: (ids: string[]) => void; label?: boolean }) {
  const n = group.options.filter((o) => value.includes(o.id)).length;
  // الأحجام: أزرار كبيرة بالعرض، والإضافات: حبوب جنب بعض
  const tiles = label && group.max === 1 && group.options.length > 1;
  const full = group.max > 1 && n >= group.max;
  const rule = group.min > 0 ? (group.max > 1 ? `اختر ${group.min} أو أكثر` : "لازم تختار") : group.max > 1 && group.max < group.options.length ? `لين ${group.max}` : "اختياري";
  return (
    <div className="grid gap-2" role="group" aria-label={group.name}>
      {label ? (
        <p className="flex items-baseline gap-2"><b className="font-display text-lg">{group.name}</b><span className={n < group.min ? "text-sm font-semibold text-warn" : "text-sm text-ink-3"}>{rule}</span></p>
      ) : null}
      <div className={cn("gap-2", tiles ? cn("grid", group.options.length === 2 || group.options.length === 4 ? "grid-cols-2" : "grid-cols-3") : "flex flex-wrap")}>
        {group.options.map((o) => {
          const on = value.includes(o.id);
          const price = toHalalas(o.price);
          return (
            <Choice key={o.id} role="checkbox" on={on} className={tiles ? "min-h-16 shrink flex-col gap-0 rounded-2xl px-2 text-base leading-tight" : undefined} disabled={!on && full} onClick={() => onChange(toggleOption(group, value, o.id))}>
              {o.name}{price ? <span className={cn("num", !on && "text-ink-3")}>+{sar(price)}</span> : null}
            </Choice>
          );
        })}
      </div>
    </div>
  );
}

/** ورقة الاختيارات: تفتح لما المنتج فيه شي لازم ينسأل عنه */
export function OptionsSheet({ product, initial, qty: startQty = 1, submitLabel = "أضف", onDone, onClose }: {
  product: MenuProduct; initial?: string[]; qty?: number; submitLabel?: string; onDone: (options: string[], qty: number) => void; onClose: () => void;
}) {
  const [ids, setIds] = useState(() => initial ?? defaultOptions(product));
  const [qty, setQty] = useState(startQty);
  const missing = missingGroup(product, ids);
  return (
    <Sheet title={product.name} onClose={onClose} footer={
      <div className="flex items-center gap-3">
        <div className="flex items-center" dir="ltr">
          <Button type="button" size="icon" variant="outline" aria-label="أقل" disabled={qty <= 1} onClick={() => setQty(qty - 1)}><Minus /></Button>
          <span className="num w-10 text-center font-display text-xl font-bold" aria-live="polite">{qty}</span>
          <Button type="button" size="icon" variant="outline" aria-label="أكثر" disabled={qty >= 99} onClick={() => setQty(qty + 1)}><Plus /></Button>
        </div>
        <Button type="button" size="xl" className="flex-1" disabled={missing !== null} onClick={() => onDone(ids, qty)}>
          {missing ? `اختر ${missing.name}` : <>{submitLabel} · <span className="num">{sar(unitHalalas(product, ids) * qty)}</span> ر.س</>}
        </Button>
      </div>
    }>
      {product.groups.filter((g) => g.options.length > 0).map((g) => <GroupChoices key={g.id} group={g} value={ids} onChange={setIds} />)}
    </Sheet>
  );
}
