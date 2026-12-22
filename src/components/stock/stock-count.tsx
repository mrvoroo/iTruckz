"use client";

import { useState, useTransition } from "react";
import { Boxes, ClipboardCheck, LoaderCircle, Lock, TriangleAlert, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge, Card, IconTile, Notice } from "@/components/kit";
import { ErrorNote } from "@/components/error-note";
import { countStock } from "@/app/t/[slug]/stock-actions";
import { useOnline, useOutbox } from "@/hooks/use-offline";
import { safely } from "@/lib/safely";
import { whole } from "./stock-moves";
import type { CountItem } from "./types";

type Line = { calc: boolean; total: string; packs: string; units: string };
const EMPTY: Line = { calc: false, total: "", packs: "", units: "" };

/** العدّ جرد: رقم واحد لكل صنف = كل الحبات اللي قدامك. اللي يعدّ مع التقفيل ما يشوف المفروض ولا الفرق، لا قبل ولا بعد.
 *  recorded = المسجّل لكل صنف: من شاشة المدير بس، يشوف الفرق قبل ما يحفظ */
export function StockCount({ slug, truckId, items, recorded, onDone, onLater, later }: { slug: string; truckId: string; items: CountItem[]; recorded?: Record<string, number>; onDone: () => void; onLater: () => void; later: string }) {
  const [id] = useState(() => crypto.randomUUID() as string);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const online = useOnline();
  const waiting = useOutbox(slug).length;
  const of = (i: CountItem): Line => lines[i.id] ?? EMPTY;
  const set = (i: CountItem, v: Partial<Line>) => setLines({ ...lines, [i.id]: { ...of(i), ...v } });
  const blank = (l: Line) => (l.calc ? l.packs === "" && l.units === "" : l.total === "");
  const total = (i: CountItem) => { const l = of(i); return l.calc ? Number(l.packs) * i.packSize + Number(l.units) : Number(l.total); };
  const left = items.filter((i) => blank(of(i))).length;
  const diff = (i: CountItem) => (recorded ? total(i) - (recorded[i.id] ?? 0) : 0);

  return (
    <Card>
      <form className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!sure) { setSure(true); window.scrollTo({ top: 0 }); return; }
          start(async () => {
            setError(null);
            const r = await safely(countStock(slug, { id, truckId, lines: items.map((i) => { const l = of(i); return { itemId: i.id, packs: l.calc ? l.packs : "", units: l.calc ? l.units : l.total }; }) }));
            if (r.error) { setError(r.error); setSure(false); } else onDone();
          });
        }}>
        <div className="flex items-center gap-3">
          <IconTile icon={Boxes} className="size-12" />
          <div>
            <h2 className="font-display text-2xl font-bold leading-tight">{sure ? "تأكد من العدد" : "عدّ البضاعة"}</h2>
            <p className="mt-0.5 text-sm text-ink-3">{sure ? "لو فيه رقم غلط ارجع وعدّله." : "كم حبة قدامك الحين؟ اكتب العدد كله. ما بقى شي؟ اكتب 0."}</p>
          </div>
        </div>
        {!sure ? <Notice tone="info" icon={ClipboardCheck}>العدّ ما يزوّد البضاعة. اشتريت شي جديد؟ سجّله من «اشتريت بضاعة».</Notice> : null}
        {waiting > 0 ? <Notice tone="warn" icon={TriangleAlert}>على الجهاز <span className="num">{waiting}</span> طلب ما وصل بعد. انتظر لين يخلص وبعدها عدّ.</Notice> : null}
        <ul className="grid divide-y divide-line">
          {items.map((i) => {
            const l = of(i);
            return (
              <li key={i.id} className="grid gap-2 py-3 first:pt-0">
                <div className="flex min-h-14 items-center justify-between gap-4">
                  <span className="min-w-0">
                    <b className="block font-display text-lg font-bold leading-snug">{i.name}</b>
                    {!sure && i.packSize > 1 ? (
                      <button type="button" className="relative text-sm font-semibold text-sky-700 after:absolute after:-inset-2.5 after:content-['']" onClick={() => set(i, { ...EMPTY, calc: !l.calc })}>
                        {l.calc ? "أكتب العدد كله" : "احسبها لي بالباكيت"}
                      </button>
                    ) : null}
                  </span>
                  {sure || l.calc ? (
                    <span className="flex shrink-0 items-baseline gap-1.5"><span className="num font-display text-3xl font-bold">{blank(l) ? "؟" : total(i)}</span><span className="text-sm text-ink-3">حبة</span></span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-2">
                      <Input inputMode="numeric" dir="ltr" value={l.total} onChange={(e) => set(i, { total: whole(e.target.value) })} aria-label={`${i.name}: كم حبة`} placeholder="؟" className="num h-14 w-26 text-center font-display text-2xl font-bold" />
                      <span className="text-sm text-ink-3">حبة</span>
                    </span>
                  )}
                </div>
                {l.calc && !sure ? (
                  <div className="grid gap-2 rounded-2xl bg-muted p-3">
                    <div className="grid grid-cols-2 gap-3">
                      <PackBox label="باكيت مقفول ما انفتح" name={`${i.name}: كم باكيت مقفول`} value={l.packs} onChange={(packs) => set(i, { packs })} />
                      <PackBox label="حبات برا الباكيت المقفول" name={`${i.name}: كم حبة مفتوحة`} value={l.units} onChange={(units) => set(i, { units })} />
                    </div>
                    <p className="text-sm font-semibold text-warn">باكيت مفتوح؟ لا تكتبه باكيت، اكتب حباته بس.</p>
                  </div>
                ) : null}
                {l.calc && !blank(l) ? (
                  <p className="text-sm text-ink-3"><span className="num">{Number(l.packs)}</span> باكيت × <span className="num">{i.packSize}</span> + <span className="num">{Number(l.units)}</span> حبة = <b className="num text-ink">{total(i)}</b> حبة</p>
                ) : null}
                {sure && recorded ? (
                  <p className="flex flex-wrap items-center gap-2 text-sm text-ink-3">المسجّل عندنا <b className="num text-ink">{recorded[i.id] ?? 0}</b>
                    <Badge tone={diff(i) === 0 ? "good" : diff(i) < 0 ? "bad" : "warn"}>{diff(i) === 0 ? "مطابق" : <>{diff(i) < 0 ? "ناقص" : "زايد"} <span className="num">{Math.abs(diff(i))}</span></>}</Badge>
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
        {sure && items.some((i) => diff(i) !== 0) ? <Notice tone="warn" icon={TriangleAlert}>فيه فرق عن المسجّل. عدّها مرة ثانية قبل ما تحفظ. بعد الحفظ يصير الرصيد هو العدد اللي كتبته.</Notice> : null}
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

function PackBox({ label, name, value, onChange }: { label: string; name: string; value: string; onChange: (v: string) => void }) {
  return (
    <span className="grid content-end gap-1.5 text-center">
      <span className="text-sm leading-snug text-ink-2">{label}</span>
      <Input inputMode="numeric" dir="ltr" value={value} onChange={(e) => onChange(whole(e.target.value))} aria-label={name} placeholder="0" className="num h-14 text-center font-display text-2xl font-bold" />
    </span>
  );
}
