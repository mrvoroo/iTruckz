"use client";

import { useState, useTransition } from "react";
import { Boxes, ClipboardCheck, LoaderCircle, Lock, Plus, TriangleAlert, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge, Card, IconTile, Notice } from "@/components/kit";
import { ErrorNote } from "@/components/error-note";
import { countStock } from "@/app/t/[slug]/stock-actions";
import { useOnline, useOutbox } from "@/hooks/use-offline";
import { safely } from "@/lib/safely";
import { whole } from "./stock-moves";
import type { CountItem } from "./types";

type Unit = "packs" | "units";
/** سطر لكل طريقة عدّ يختارها: باكيت، أو حبة، أو الاثنين. ما اختارها = ما فيه سطر */
type Line = Partial<Record<Unit, string>>;
const UNITS: { unit: Unit; label: string }[] = [{ unit: "packs", label: "باكيت" }, { unit: "units", label: "حبة" }];

/** العدّ جرد: لكل صنف يختار باكيت أو حبة ويكتب العدد، ويقدر يضيف السطر الثاني. اللي يعدّ مع التقفيل ما يشوف المفروض ولا الفرق، لا قبل ولا بعد.
 *  recorded = المسجّل لكل صنف: من شاشة المدير بس، يشوف الفرق قبل ما يحفظ */
export function StockCount({ slug, truckId, items, recorded, onDone, onLater, later }: { slug: string; truckId: string; items: CountItem[]; recorded?: Record<string, number>; onDone: () => void; onLater: () => void; later: string }) {
  const [id] = useState(() => crypto.randomUUID() as string);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const online = useOnline();
  const waiting = useOutbox(slug).length;
  const of = (i: CountItem): Line => lines[i.id] ?? (i.packSize > 1 ? {} : { units: "" });
  const set = (i: CountItem, v: Line) => setLines({ ...lines, [i.id]: v });
  // سطر مفتوح وفاضي = ناقص، عشان ما ينحسب صفر من غير ما يقصد
  const blank = (l: Line) => { const v = Object.values(l); return !v.length || v.some((x) => x === ""); };
  const total = (i: CountItem) => Number(of(i).packs ?? 0) * i.packSize + Number(of(i).units ?? 0);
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
            const r = await safely(countStock(slug, { id, truckId, lines: items.map((i) => { const l = of(i); return { itemId: i.id, packs: l.packs ?? "", units: l.units ?? "" }; }) }));
            if (r.error) { setError(r.error); setSure(false); } else onDone();
          });
        }}>
        <div className="flex items-center gap-3">
          <IconTile icon={Boxes} className="size-12" />
          <div>
            <h2 className="font-display text-2xl font-bold leading-tight">{sure ? "تأكد من العدد" : "عدّ البضاعة"}</h2>
            <p className="mt-0.5 text-sm text-ink-3">{sure ? "لو فيه رقم غلط ارجع وعدّله." : "عدّ اللي قدامك الحين. اختر باكيت أو حبة، أو الاثنين. ما بقى شي؟ اختر حبة واكتب 0."}</p>
          </div>
        </div>
        {!sure ? <Notice tone="info" icon={ClipboardCheck}>العدّ ما يزوّد البضاعة. اشتريت شي جديد؟ سجّله من «اشتريت بضاعة».</Notice> : null}
        {waiting > 0 ? <Notice tone="warn" icon={TriangleAlert}>على الجهاز <span className="num">{waiting}</span> طلب ما وصل بعد. انتظر لين يخلص وبعدها عدّ.</Notice> : null}
        <ul className="grid divide-y divide-line">
          {items.map((i) => {
            const l = of(i);
            return (
              <li key={i.id} className="grid gap-2 py-3 first:pt-0">
                <div className="flex min-h-10 items-center justify-between gap-4">
                  <b className="min-w-0 font-display text-lg font-bold leading-snug">{i.name}</b>
                  {!blank(l) && (sure || i.packSize > 1) ? <span className="flex shrink-0 items-baseline gap-1.5"><span className="num font-display text-3xl font-bold">{total(i)}</span><span className="text-sm text-ink-3">حبة</span></span> : null}
                </div>
                {!sure ? UNITS.filter((u) => l[u.unit] !== undefined).map(({ unit, label }) => (
                  <div key={unit} className="flex items-center gap-3">
                    <Input autoFocus={i.packSize > 1} inputMode="numeric" dir="ltr" value={l[unit]} onChange={(e) => set(i, { ...l, [unit]: whole(e.target.value) })} aria-label={`${i.name}: كم ${label}`} placeholder="؟" className="num h-14 w-28 text-center font-display text-2xl font-bold" />
                    <span className="min-w-0 flex-1 font-semibold">{label}{unit === "packs" ? <span className="block text-sm font-normal text-ink-3">مقفول، فيه <span className="num">{i.packSize}</span> حبة</span> : null}</span>
                    {i.packSize > 1 ? <Button type="button" size="icon" variant="ghost" className="text-ink-3" aria-label={`${i.name}: شيل سطر ${label}`} onClick={() => { const next = { ...l }; delete next[unit]; set(i, next); }}><X /></Button> : null}
                  </div>
                )) : null}
                {!sure && i.packSize > 1 && UNITS.some((u) => l[u.unit] === undefined) ? (
                  <div className="flex gap-2">
                    {UNITS.filter((u) => l[u.unit] === undefined).map(({ unit, label }) => (
                      <Button key={unit} type="button" variant="outline" size="lg" className="flex-1" aria-label={`${i.name}: عدّ بالـ${label}`} onClick={() => set(i, { ...l, [unit]: "" })}><Plus /> {label}</Button>
                    ))}
                  </div>
                ) : null}
                {!blank(l) && l.packs !== undefined ? (
                  <p className="text-sm text-ink-3"><span className="num">{Number(l.packs)}</span> باكيت × <span className="num">{i.packSize}</span>{l.units !== undefined ? <> + <span className="num">{Number(l.units)}</span> حبة</> : null} = <b className="num text-ink">{total(i)}</b> حبة</p>
                ) : null}
                {!sure && l.packs !== undefined ? <p className="text-sm font-semibold text-warn">الباكيت المفتوح لا تحسبه باكيت، عدّ حباته في سطر الحبة.</p> : null}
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
