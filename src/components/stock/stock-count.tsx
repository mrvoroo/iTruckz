"use client";

import { useState, useTransition } from "react";
import { Boxes, LoaderCircle, Lock, TriangleAlert, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, IconTile, Notice } from "@/components/kit";
import { ErrorNote } from "@/components/error-note";
import { countStock } from "@/app/t/[slug]/stock-actions";
import { useOnline, useOutbox } from "@/hooks/use-offline";
import { safely } from "@/lib/safely";
import { whole } from "./stock-moves";
import type { CountItem } from "./types";

type Line = { packs: string; units: string };

/** عدّ البضاعة: اللي يعدّ ما يشوف المفروض ولا الفرق، لا قبل ولا بعد. المالك يوصله الناقص */
export function StockCount({ slug, truckId, items, onDone, onLater, later }: { slug: string; truckId: string; items: CountItem[]; onDone: () => void; onLater: () => void; later: string }) {
  const [id] = useState(() => crypto.randomUUID() as string);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const online = useOnline();
  const waiting = useOutbox(slug).length;
  const of = (i: CountItem): Line => lines[i.id] ?? { packs: "", units: "" };
  const set = (i: CountItem, v: Partial<Line>) => setLines({ ...lines, [i.id]: { ...of(i), ...v } });
  const total = (i: CountItem) => Number(of(i).packs) * i.packSize + Number(of(i).units);
  const left = items.filter((i) => of(i).packs === "" && of(i).units === "").length;

  return (
    <Card>
      <form className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!sure) { setSure(true); window.scrollTo({ top: 0 }); return; }
          start(async () => {
            setError(null);
            const r = await safely(countStock(slug, { id, truckId, lines: items.map((i) => ({ itemId: i.id, packs: of(i).packs, units: of(i).units })) }));
            if (r.error) { setError(r.error); setSure(false); } else onDone();
          });
        }}>
        <div className="flex items-center gap-3">
          <IconTile icon={Boxes} className="size-12" />
          <div>
            <h2 className="font-display text-2xl font-bold leading-tight">{sure ? "تأكد من العدد" : "عدّ البضاعة"}</h2>
            <p className="mt-0.5 text-sm text-ink-3">{sure ? "لو فيه رقم غلط ارجع وعدّله." : "عدّ اللي باقي قدامك. ما بقى شي؟ اكتب 0."}</p>
          </div>
        </div>
        {waiting > 0 ? <Notice tone="warn" icon={TriangleAlert}>على الجهاز <span className="num">{waiting}</span> طلب ما وصل بعد. انتظر لين يخلص وبعدها عدّ.</Notice> : null}
        <ul className="grid divide-y divide-line">
          {items.map((i) => (
            <li key={i.id} className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0">
              <b className="font-display text-lg font-bold leading-snug">{i.name}</b>
              {sure ? <span className="flex items-baseline gap-1.5"><span className="num font-display text-3xl font-bold">{total(i)}</span><span className="text-sm text-ink-3">حبة</span></span> : (
                <span className="flex items-center gap-2">
                  {i.packSize > 1 ? (
                    <>
                      <span className="grid justify-items-center gap-1">
                        <Input inputMode="numeric" dir="ltr" value={of(i).packs} onChange={(e) => set(i, { packs: whole(e.target.value) })} aria-label={`${i.name}: كم باكيت مقفول`} placeholder="0" className="num h-14 w-22 text-center font-display text-2xl font-bold" />
                        <span className="text-xs text-ink-3">باكيت (<span className="num">{i.packSize}</span>)</span>
                      </span>
                      <span aria-hidden className="pb-5 text-ink-3">+</span>
                    </>
                  ) : null}
                  <span className="grid justify-items-center gap-1">
                    <Input inputMode="numeric" dir="ltr" value={of(i).units} onChange={(e) => set(i, { units: whole(e.target.value) })} aria-label={`${i.name}: كم حبة`} placeholder="0" className="num h-14 w-22 text-center font-display text-2xl font-bold" />
                    <span className="text-xs text-ink-3">{i.packSize > 1 ? "حبة مفتوحة" : "حبة"}</span>
                  </span>
                </span>
              )}
            </li>
          ))}
        </ul>
        {!online ? <Notice tone="warn" icon={WifiOff}>العدّ يحتاج نت. خلّها، وعدّها أول ما يرجع.</Notice> : null}
        <Button type="submit" size="xl" disabled={pending || left > 0 || !online}>
          {pending ? <LoaderCircle className="animate-spin" /> : sure ? <Lock /> : null} {sure ? "العدّ نهائي، احفظ" : left > 0 ? <>باقي <span className="num">{left}</span></> : "التالي"}
        </Button>
        {sure ? <Button type="button" variant="ghost" size="lg" disabled={pending} onClick={() => setSure(false)}>عدّل رقم</Button> : <Button type="button" variant="ghost" size="lg" onClick={onLater}>{later}</Button>}
        {error ? <ErrorNote text={error} /> : null}
      </form>
    </Card>
  );
}
