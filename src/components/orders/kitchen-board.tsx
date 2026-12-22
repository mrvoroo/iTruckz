"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BellRing, Check, ChefHat, CloudOff, Flame, LoaderCircle, MessageSquareText, MoonStar, PackageX, PencilLine, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/kit";
import { advanceOrder } from "@/app/t/[slug]/order-actions";
import { useLiveOrders, type OrderEvent } from "@/hooks/use-live-orders";
import { useOnline } from "@/hooks/use-offline";
import { useSoundReady } from "@/hooks/use-sound";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { playNewOrder, unlockSound } from "@/lib/sound";
import type { OrderItem, RemovedItem } from "./order-lines";
import { SoldOutSheet } from "./product-grid";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

export type KitchenOrder = {
  id: string; number: number; status: "new" | "preparing" | "ready"; createdAt: string;
  carType: string | null; carColor: string | null; note: string | null; offline?: boolean;
  editedAt: string | null; items: OrderItem[]; removed: RemovedItem[];
};

const WARN_MIN = 5; // بعد 5 دقايق الكارت يصفّر
const LATE_MIN = 10; // بعد 10 دقايق يحمرّ

const COLUMNS = [
  { key: "new", title: "جديد", empty: "ما فيه طلبات جديدة", dot: "bg-[#38bdf8]", next: { to: "preparing" as const, label: "ابدأ التجهيز" } },
  { key: "preparing", title: "يتجهز", empty: "ما فيه شي على النار", dot: "bg-saffron-400", next: { to: "ready" as const, label: "جاهز" } },
  { key: "ready", title: "جاهز", empty: "ما فيه طلبات تنتظر التسليم", dot: "bg-good", next: null },
] as const;

// شاشة المطبخ: داكنة وتتقري من مترين. الطلب يوصل لحظياً، أقدم طلب فوق، وزرار وحد للخطوة الجاية
export function KitchenBoard({ slug, tenantId, orders, products }: { slug: string; tenantId: string; orders: KitchenOrder[]; products: { id: string; name: string; soldOut: boolean }[] }) {
  const [started, setStarted] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const [flash, setFlash] = useState<{ number: number | null; edited: boolean } | null>(null);
  const [soldOpen, setSoldOpen] = useState(false);
  const known = useRef(new Map(orders.map((o) => [o.id, o.editedAt])));
  const online = useOnline();
  const sound = useSoundReady();
  const awake = useWakeLock(started);

  // الساعة للعدّادات (كل 15 ثانية كفاية)
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 15_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, []);

  const onEvent = useCallback((e: OrderEvent) => {
    const before = known.current.get(e.id);
    // التعديل يوصل بصوت مثل الجديد، عشان المطبخ ما يجهّز شي انشال
    const edited = before !== undefined && sameTime(before, e.editedAt) === false && e.status !== "cancelled";
    if ((e.type === "new" && before === undefined) || edited) {
      playNewOrder();
      setFlash({ number: e.number, edited });
      setTimeout(() => setFlash(null), 4000);
    }
    if (e.type === "new" || before !== undefined) known.current.set(e.id, e.editedAt);
  }, []);
  useLiveOrders(tenantId, onEvent);

  if (!started) {
    const waiting = orders.filter((o) => o.status === "new").length;
    return (
      <div className="mx-auto grid w-full max-w-md justify-items-center gap-6 py-10 text-center sm:py-16">
        <span className="grid size-24 place-items-center rounded-[28px] bg-card text-saffron-400 ring-1 ring-line"><ChefHat className="size-12" strokeWidth={1.8} /></span>
        <div>
          <h2 className="font-display text-3xl font-bold">شاشة المطبخ</h2>
          <p className="mt-2 text-lg text-ink-3">
            {waiting ? <>فيه <b className="num text-ink">{waiting}</b> {waiting > 2 && waiting < 11 ? "طلبات" : "طلب"} ينتظر. </> : null}
            اضغط وابدأ، ويوصلك صوت مع كل طلب جديد. ارفع صوت الجهاز.
          </p>
        </div>
        <Button size="xl" variant="sun" className="h-16 w-full text-xl" onClick={() => { unlockSound(); setStarted(true); }}>
          <Volume2 /> ابدأ الشغل
        </Button>
      </div>
    );
  }

  const soldOut = products.filter((p) => p.soldOut);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-end gap-3">
        {soldOut.length ? <p className="min-w-0 flex-1 text-ink-2"><b className="text-saffron-300">خلص اليوم:</b> {soldOut.map((p) => p.name).join("، ")}</p> : null}
        <Button size="lg" variant="outline" onClick={() => { unlockSound(); playNewOrder(); }}><Volume2 /> جرّب الصوت</Button>
        <Button size="lg" variant="outline" onClick={() => setSoldOpen(true)}><PackageX /> خلص صنف</Button>
      </div>
      {soldOpen ? <SoldOutSheet slug={slug} products={products} onClose={() => setSoldOpen(false)} /> : null}
      {!sound ? (
        <Notice tone="bad" icon={VolumeX} role="alert" className="items-center text-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">الصوت مقفول، وما راح تسمع الطلب الجديد.
            <Button size="lg" variant="sun" onClick={() => { unlockSound(); playNewOrder(); }}><Volume2 /> شغّل الصوت</Button></div>
        </Notice>
      ) : null}
      {!awake ? <Notice tone="warn" icon={MoonStar} className="text-base">الشاشة ممكن تنام لحالها. خل الجهاز على الشاحن، ومن إعداداته خل قفل الشاشة «أبداً».</Notice> : null}
      {!online ? (
        <Notice tone="warn" icon={CloudOff} role="alert" className="text-base">النت مقطوع، والطلبات الجديدة ما توصلك لين يرجع. اسأل المندوب عن الطلبات.</Notice>
      ) : null}
      <div className="pointer-events-none fixed inset-x-0 top-20 z-30 grid justify-items-center px-4" aria-live="assertive">
        <AnimatePresence>
          {flash !== null ? (
            <motion.div key="flash" initial={{ opacity: 0, y: -24, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.22 }}
              className="flex items-center gap-3 rounded-2xl bg-saffron-400 px-6 py-4 font-display text-2xl font-bold text-saffron-900 shadow-2xl shadow-black/50">
              {flash.edited ? <PencilLine className="size-7" /> : <BellRing className="size-7" />} {flash.edited ? "تعدّل طلب" : "طلب جديد"} <span className="num">#{flash.number}</span>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
      <div className="grid items-start gap-x-4 gap-y-7 md:grid-cols-2 xl:grid-cols-[1fr_1fr_19rem]">
        {COLUMNS.map((col) => {
          const list = orders.filter((o) => o.status === col.key).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          return (
            <section key={col.key} aria-label={col.title} className={cn("grid content-start gap-3", col.key === "ready" && "md:col-span-2 md:grid-cols-2 xl:col-span-1 xl:grid-cols-1")}>
              <h2 className={cn("flex items-center gap-2.5 px-1 font-display text-xl font-bold", col.key === "ready" && "md:col-span-2 xl:col-span-1")}>
                <span aria-hidden className={cn("size-3 rounded-full", col.dot)} /> {col.title}
                <span className="num ms-auto rounded-full bg-card px-3 py-0.5 text-lg text-ink-2">{list.length}</span>
              </h2>
              {list.length === 0 ? <p className="rounded-2xl border-2 border-dashed border-line p-6 text-center text-ink-3">{col.empty}</p> : null}
              <AnimatePresence initial={false} mode="popLayout">
                {list.map((o) => (
                  <motion.div key={o.id} layout="position" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
                    {o.status === "ready" ? <ReadyTicket o={o} now={now} /> : <Ticket slug={slug} o={o} now={now} next={col.next!} />}
                  </motion.div>
                ))}
              </AnimatePresence>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** السيرفر والبث اللحظي يكتبون الوقت بشكلين */
const sameTime = (a: string | null, b: string | null) => (a && b ? new Date(a).getTime() === new Date(b).getTime() : a === b);
const minutes = (o: KitchenOrder, now: number | null) => (now ? Math.max(0, Math.floor((now - new Date(o.createdAt).getTime()) / 60_000)) : 0);
const carOf = (o: KitchenOrder) => [o.carType, o.carColor].filter(Boolean).join(" · ");

function ReadyTicket({ o, now }: { o: KitchenOrder; now: number | null }) {
  const car = carOf(o);
  return (
    <article className="flex items-center gap-3 rounded-2xl bg-good-bg p-4 text-good">
      <Check aria-hidden className="size-7 shrink-0" strokeWidth={3} />
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-2"><span className="num font-display text-2xl font-bold text-ink">#{o.number}</span><span className="truncate font-semibold text-ink-2">{car}</span></p>
        <p className="text-sm font-semibold">ينتظر المندوب يسلّمه</p>
      </div>
      <Age mins={minutes(o, now)} ready={now !== null} className="text-lg text-ink-2" />
    </article>
  );
}

function Age({ mins, ready, className }: { mins: number; ready: boolean; className?: string }) {
  if (!ready) return <span className={className}>…</span>;
  return mins >= 60
    ? <span className={cn("shrink-0 whitespace-nowrap font-display font-bold", className)}><span className="num">{Math.floor(mins / 60)}</span> س <span className="num">{mins % 60}</span> د</span>
    : <span className={cn("shrink-0 whitespace-nowrap font-display font-bold", className)}><span className="num">{mins}</span> د</span>;
}

function Ticket({ slug, o, now, next }: { slug: string; o: KitchenOrder; now: number | null; next: { to: "preparing" | "ready"; label: string } }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const mins = minutes(o, now);
  const late = mins >= LATE_MIN;
  const warn = !late && mins >= WARN_MIN;
  const car = carOf(o);

  return (
    <article className={cn("overflow-hidden rounded-[var(--radius-card)] bg-card ring-2", late ? "ring-[#ff5a50]" : warn ? "ring-saffron-400" : "ring-line")}>
      {/* العمر: لون + رقم + كلمة، فما يعتمد على اللون لوحده */}
      <header className={cn("flex items-center gap-3 px-4 py-2.5", late ? "bg-[#c42b22] text-white" : warn ? "bg-saffron-400 text-saffron-900" : "bg-[#123a52] text-ink")}>
        <span className="num font-display text-4xl font-bold leading-none">#{o.number}</span>
        <span className="min-w-0 flex-1 truncate text-lg font-semibold">{car}</span>
        {late ? <span className="font-bold">متأخر</span> : null}
        <Age mins={mins} ready={now !== null} className="text-2xl" />
      </header>
      <div aria-hidden className="h-1.5 bg-black/30">
        <div className={cn("h-full origin-right transition-transform duration-1000", late ? "bg-[#ff5a50]" : warn ? "bg-saffron-300" : "bg-[#38bdf8]")} style={{ transform: `scaleX(${Math.min(1, mins / LATE_MIN)})` }} />
      </div>
      {o.removed.length || o.items.some((i) => i.added) ? (
        <p className="flex items-center gap-2 bg-saffron-300 px-4 py-2 text-lg font-bold text-saffron-900"><PencilLine aria-hidden className="size-5" /> الطلب تعدّل، انتبه للفرق</p>
      ) : null}
      <div className="grid gap-4 p-4">
        <ul className="grid gap-3">
          {o.items.map((i) => (
            <li key={i.id} className={cn("flex items-start gap-3", i.added && "-mx-2 rounded-2xl bg-good-bg p-2 ring-2 ring-good")}>
              <span className={cn("num grid h-11 min-w-11 shrink-0 place-items-center rounded-xl px-2 font-display text-2xl font-bold", i.qty > 1 ? "bg-ink text-background" : "bg-[#1d4358] text-ink")}>{i.qty}</span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="text-[1.625rem] font-bold leading-snug">{i.name} {i.added ? <span className="ms-1 inline-block rounded-lg bg-good px-2 text-lg text-[#05210f]">+ جديد</span> : null}</p>
                <div className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
                  {i.options.map((x) => <span key={x} className="rounded-lg bg-saffron-300 px-2.5 py-1 text-lg font-bold leading-tight text-saffron-900">{x}</span>)}
                  {i.note ? <span className="rounded-lg bg-sky-100 px-2.5 py-1 text-lg font-semibold leading-tight text-sky-800">{i.note}</span> : null}
                </div>
              </div>
            </li>
          ))}
          {o.removed.map((r, k) => (
            <li key={`r${k}`} className="-mx-2 flex items-center gap-3 rounded-2xl bg-bad-bg p-2 text-bad ring-2 ring-bad">
              <span className="num grid h-11 min-w-11 shrink-0 place-items-center rounded-xl bg-black/30 px-2 font-display text-2xl font-bold line-through">{r.qty}</span>
              <p className="min-w-0 flex-1 text-xl font-bold leading-snug"><s>{r.name}{r.options ? ` · ${r.options}` : ""}</s></p>
              <span className="shrink-0 rounded-lg bg-bad px-2 text-lg font-bold text-[#2a0505]">انشال</span>
            </li>
          ))}
        </ul>
        {o.note ? <Notice icon={MessageSquareText} className="text-lg">{o.note}</Notice> : null}
        {o.offline ? <Notice tone="warn" icon={CloudOff}>انطلب والنت مقطوع. تأكد من المندوب، يمكن العميل استلمه من قبل.</Notice> : null}
        <Button size="xl" disabled={pending} className={cn("h-16 text-xl font-bold", next.to === "ready" && "bg-[#6fe08a] text-[#05210f] hover:bg-[#8ceaa2]")}
          onClick={() => start(async () => { setError(null); const r = await safely(advanceOrder(slug, o.id, next.to)); if (r.error) setError(r.error); })}>
          {pending ? <LoaderCircle className="animate-spin" /> : next.to === "ready" ? <Check strokeWidth={3} /> : <Flame />} {next.label}
        </Button>
        {error ? <ErrorNote text={error} className="text-base" /> : null}
      </div>
    </article>
  );
}
