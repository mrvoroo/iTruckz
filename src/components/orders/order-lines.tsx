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
    <ul className="grid gap-2">
      {items.map((i) => (
        <li key={i.id} className="flex items-start gap-2.5">
          <span className="num mt-px grid h-6 min-w-7 shrink-0 place-items-center rounded-lg bg-muted px-1 text-sm font-bold">{i.qty}</span>
          <span className="min-w-0 flex-1">
            <span className="font-semibold">{i.name}</span>{" "}
            {i.added ? <span className="ms-2 whitespace-nowrap rounded-full bg-good-bg px-2 py-0.5 text-xs font-bold text-good">انضاف بعدين</span> : null}
            {i.options.length ? <span className="block text-sm text-ink-2">{i.options.join("، ")}</span> : null}
            {i.note ? <span className="block text-sm text-ink-3">«{i.note}»</span> : null}
          </span>
        </li>
      ))}
      {removed.map((r, k) => (
        <li key={`r${k}`} className="flex items-start gap-2.5 text-ink-3">
          <span className="num mt-px grid h-6 min-w-7 shrink-0 place-items-center rounded-lg bg-bad-bg px-1 text-sm font-bold text-bad">{r.qty}</span>
          <span className="min-w-0 flex-1"><s>{r.name}{r.options ? ` · ${r.options}` : ""}</s> <span className="ms-1 whitespace-nowrap rounded-full bg-bad-bg px-2 py-0.5 text-xs font-bold text-bad">انشال</span></span>
        </li>
      ))}
    </ul>
  );
}
