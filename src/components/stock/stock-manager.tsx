"use client";

import { useState, useTransition } from "react";
import { Boxes, CircleCheck, ClipboardCheck, PauseCircle, PencilLine, PlayCircle, Plus, ShoppingBasket, Trash2, TriangleAlert, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, Card, IconTile, NightPanel, Notice, listCard } from "@/components/kit";
import { ErrorNote } from "@/components/error-note";
import { setStockActive } from "@/app/t/[slug]/stock-actions";
import { money, riyadhTime } from "@/components/orders/labels";
import { safely } from "@/lib/safely";
import { StockCount } from "./stock-count";
import { StockItemForm } from "./stock-item-form";
import { StockMoves } from "./stock-moves";
import type { MenuLinks, StockGap, StockItem, StockMove } from "./types";

const MAX = 10;

export function StockManager({ slug, truckId, shiftOpen, items, gaps, moves, menu }: { slug: string; truckId: string; shiftOpen: boolean; items: StockItem[]; gaps: StockGap[]; moves: StockMove[]; menu: MenuLinks }) {
  const [view, setView] = useState<"list" | "count" | "new" | string>("list"); // غير كذا = تعديل الصنف اللي هذا رقمه
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const active = items.filter((i) => i.active);
  const paused = items.filter((i) => !i.active);
  const editing = items.find((i) => i.id === view) ?? null;
  const go = (v: string) => { setSaved(null); setError(null); setView(v); window.scrollTo({ top: 0 }); };
  const toggle = (i: StockItem) => start(async () => {
    if (i.active && !window.confirm(`توقف عدّ «${i.name}»؟ لو رجّعته يبدأ من جديد.`)) return;
    const r = await safely(setStockActive(slug, i.id, !i.active));
    setError(r.error ?? null);
  });

  // أول مرة: وش الفايدة، وعلى طول أول صنف
  if (!items.length && view !== "new") {
    return (
      <NightPanel label="البضاعة">
        <div className="grid gap-3">
          <h2 className="font-display text-2xl font-bold leading-snug">كوب طلع من العربة وما تسجّل؟ يبان هنا.</h2>
          <ol className="grid gap-2 text-night-ink-2">
            {["اختر أهم 3 أصناف عندك: أكواب، خبز، لحم.", "كل بيعة تنقصها لحالها.", "الموظف يعدّها مع التقفيل، ويوصلك الناقص."].map((t, i) => (
              <li key={t} className="flex items-start gap-3"><span className="num grid size-7 shrink-0 place-items-center rounded-full bg-white/12 text-sm font-bold text-night-ink">{i + 1}</span><span className="pt-0.5 leading-relaxed">{t}</span></li>
            ))}
          </ol>
        </div>
        <Button size="xl" className="bg-white text-night-900 hover:bg-white/90" onClick={() => go("new")}><Plus /> ابدأ بأول صنف</Button>
      </NightPanel>
    );
  }
  if (view === "count") {
    return <StockCount slug={slug} truckId={truckId} items={active} recorded={Object.fromEntries(active.map((i) => [i.id, i.balance]))} later="رجوع" onLater={() => go("list")} onDone={() => { go("list"); setSaved("انحفظ العدّ. لو فيه فرق تلقاه تحت."); }} />;
  }
  if (view === "new" || editing) {
    const refs = new Set(editing?.usage.map((u) => u.instead));
    return (
      <StockItemForm key={view} slug={slug} item={editing} others={items.filter((x) => x.id !== editing?.id && (x.active || refs.has(x.id)))} menu={menu}
        onClose={() => go("list")} onDone={(name) => { go("list"); setSaved(editing ? `انحفظ «${name}»` : `«${name}» صار ينعدّ. سجّل اللي عندك منه الحين من «عدّ البضاعة».`); }} />
    );
  }
  const never = active.filter((i) => !i.countedAt).length;

  return (
    <div className="grid min-w-0 gap-5">
      {saved ? <Notice tone="good" icon={CircleCheck} role="status">{saved}</Notice> : null}
      {error ? <ErrorNote text={error} /> : null}

      {active.length ? (
        <>
          {never ? <Notice tone="info" icon={ClipboardCheck}>عدّ اللي عندك الحين. لو سجّلت شراء قبلها نقارن العدد فيه، وأي فرق يبان.</Notice> : null}
          <ul className={listCard}>
            {active.map((i) => {
              const low = i.lowAt > 0 && i.balance <= i.lowAt;
              return (
                <li key={i.id} className="flex min-h-20 items-center gap-2 py-3 ps-4 pe-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-lg font-bold leading-snug">{i.name}</p>
                    <p className="text-sm text-ink-3">{i.countedAt ? <>آخر عدّ {riyadhTime(i.countedAt)}</> : "ما انعدّ للحين"}</p>
                  </div>
                  {i.countedAt || i.balance > 0 ? (
                    <span className="text-end">
                      <span className="flex items-baseline justify-end gap-1.5"><span className={cn("num font-display text-3xl font-bold leading-none", (low || i.balance < 0) && "text-bad")}>{i.balance}</span><span className="text-sm text-ink-3">حبة</span></span>
                      {low || i.balance < 0 ? <Badge tone="bad" className="mt-1.5"><TriangleAlert aria-hidden className="size-3.5" /> {i.balance < 0 ? "عدّها من جديد" : "قربت تخلص"}</Badge>
                        : i.packSize > 1 && i.balance >= i.packSize ? <span className="text-sm text-ink-3"><span className="num">{Math.floor(i.balance / i.packSize)}</span> باكيت{i.balance % i.packSize ? <> و<span className="num">{i.balance % i.packSize}</span></> : null}</span> : null}
                    </span>
                  ) : null}
                  <span className="flex">
                    <Button type="button" size="icon" variant="ghost" className="text-ink-3" aria-label={`عدّل ${i.name}`} onClick={() => go(i.id)}><PencilLine /></Button>
                    <Button type="button" size="icon" variant="ghost" className="-ms-1 text-ink-3" aria-label={`أوقف ${i.name}`} disabled={pending} onClick={() => toggle(i)}><PauseCircle /></Button>
                  </span>
                </li>
              );
            })}
          </ul>
          <Button size="xl" onClick={() => go("count")}><ClipboardCheck /> عدّ البضاعة</Button>
          <StockMoves slug={slug} truckId={truckId} items={active} drawer={shiftOpen ? "ask" : "none"} />
        </>
      ) : null}
      {active.length < MAX ? <Button size="lg" variant="outline" onClick={() => go("new")}><Plus /> أضف صنف</Button> : <p className="px-1 text-sm text-ink-3">10 أصناف تكفي. لو تبي غيرها أوقف وحدة.</p>}

      {active.length && !never ? (
        <section className="grid gap-2">
          <h2 className="px-1 font-display text-lg font-bold">الناقص والزايد، آخر 30 يوم</h2>
          {gaps.length ? (
            <ul className={listCard}>
              {gaps.map((g) => (
                <li key={g.key} className="flex min-h-18 items-center gap-3 px-4 py-3">
                  <IconTile icon={g.diff < 0 ? TriangleAlert : Boxes} tone={g.diff < 0 ? "bad" : "warn"} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug">{g.diff < 0 ? "ناقص" : "زايد"} <span className="num">{Math.abs(g.diff)}</span> من «{g.name}»</p>
                    <p className="text-sm leading-snug text-ink-3">{g.who ? `${g.who} · ` : ""}{riyadhTime(g.at)}</p>
                  </div>
                  {g.diff < 0 && g.value > 0 ? <span className="shrink-0 text-end text-sm text-ink-3">حوالي <b className="num font-display text-lg text-ink">{money(g.value)}</b> ر.س</span> : null}
                </li>
              ))}
            </ul>
          ) : <Card className="flex items-center gap-3"><IconTile icon={CircleCheck} tone="good" /><p className="font-semibold">كله مضبوط. ما نقص شي.</p></Card>}
          {gaps.some((g) => g.diff < 0) ? <p className="px-1 text-sm text-ink-3">الناقص ممكن يكون بيع ما تسجّل، أو شي تلف وما انكتب. اسأل قبل ما تحكم.</p> : null}
        </section>
      ) : null}

      {moves.length ? (
        <section className="grid gap-2">
          <h2 className="px-1 font-display text-lg font-bold">الشراء والتالف</h2>
          <ul className={listCard}>
            {moves.map((m) => (
              <li key={m.id} className="flex min-h-18 items-center gap-3 px-4 py-3">
                <IconTile icon={m.undo ? Undo2 : m.kind === "purchase" ? ShoppingBasket : Trash2} tone={m.undo ? "muted" : m.kind === "purchase" ? "info" : "warn"} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">{m.undo ? "تراجع عن شراء" : m.kind === "purchase" ? "شراء" : m.fromOrder ? "تلف مع طلب ملغي" : "تلف"} <span className="num">{Math.abs(m.qty)}</span> من «{m.name}»</p>
                  <p className="text-sm leading-snug text-ink-3">{[m.who, riyadhTime(m.at), m.note].filter(Boolean).join(" · ")}</p>
                </div>
                {m.amount ? <span className="shrink-0 text-sm text-ink-3"><b className="num font-display text-lg text-ink">{money(Math.abs(m.amount))}</b> ر.س</span> : null}
              </li>
            ))}
          </ul>
          <p className="px-1 text-sm text-ink-3">سجّلت شراء غلط؟ امسحه من المصاريف، ولو كان من الدرج تراجع عنه من الوردية. البضاعة ترجع لحالها.</p>
        </section>
      ) : null}

      {paused.length ? (
        <section className="grid gap-2">
          <h2 className="px-1 font-display text-lg font-bold">موقوفة</h2>
          <ul className={listCard}>
            {paused.map((i) => (
              <li key={i.id} className="flex min-h-14 items-center justify-between gap-3 py-2 ps-4 pe-2">
                <span className="text-ink-2">{i.name}</span>
                <Button type="button" variant="ghost" disabled={pending} onClick={() => toggle(i)}><PlayCircle /> رجّعه</Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
