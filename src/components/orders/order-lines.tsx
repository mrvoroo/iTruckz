import { SUGAR_LABEL } from "./labels";

export type OrderItem = { id: string; name: string; qty: number; price: number; options: string[]; note: string | null; added: boolean };
export type RemovedItem = { name: string; options: string | null; qty: number };

type RawItem = {
  id: string; name: string; qty: number; unit_price?: number; sugar: string | null; note: string | null; added_at: string | null;
  order_item_options: { name: string; is_default: boolean; n: number }[] | null;
};

/** صنف من الداتابيز للعرض: العادي ما ينكتب، والسكر القديم يبان لو الطلب من قبل الاختيارات */
export function toItem(i: RawItem): OrderItem {
  const opts = [...(i.order_item_options ?? [])].sort((a, b) => a.n - b.n);
  const old = opts.length === 0 && i.sugar && i.sugar !== "normal" ? [`سكر ${SUGAR_LABEL[i.sugar as keyof typeof SUGAR_LABEL]}`] : [];
  return { id: i.id, name: i.name, qty: i.qty, price: Number(i.unit_price ?? 0), options: [...opts.filter((o) => !o.is_default).map((o) => o.name), ...old], note: i.note, added: i.added_at !== null };
}

/** أصناف الطلب باختياراتها، والجديد والمشطوب بعد التعديل */
export function OrderLines({ items, removed }: { items: OrderItem[]; removed: RemovedItem[] }) {
  return (
    <ul className="grid gap-1.5 text-[0.9375rem]">
      {items.map((i) => (
        <li key={i.id} className="flex items-baseline gap-2">
          <span className="num w-7 shrink-0 font-bold">{i.qty}×</span>
          <span className="min-w-0 flex-1">
            <span className="font-semibold">{i.name}</span>
            {i.options.length ? <span className="text-ink-2"> · {i.options.join("، ")}</span> : null}
            {i.note ? <span className="text-ink-3"> «{i.note}»</span> : null}
            {i.added ? <span className="ms-1.5 text-sm font-bold text-good">انضاف بعدين</span> : null}
          </span>
        </li>
      ))}
      {removed.map((r, k) => (
        <li key={`r${k}`} className="flex items-baseline gap-2 text-ink-3">
          <span className="num w-7 shrink-0 font-bold">{r.qty}×</span>
          <span className="min-w-0 flex-1"><s>{r.name}{r.options ? ` · ${r.options}` : ""}</s> <span className="text-sm font-bold text-bad">انشال</span></span>
        </li>
      ))}
    </ul>
  );
}
