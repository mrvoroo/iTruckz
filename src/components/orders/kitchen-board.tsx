"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BellRing, ChefHat, CloudOff, LoaderCircle, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { advanceOrder } from "@/app/t/[slug]/order-actions";
import { useLiveOrders, type OrderEvent } from "@/hooks/use-live-orders";
import { playNewOrder, unlockSound } from "@/lib/sound";
import { SUGAR_LABEL } from "./labels";

export type KitchenOrder = {
  id: string; number: number; status: "new" | "preparing" | "ready"; createdAt: string;
  carType: string | null; carColor: string | null; note: string | null; offline?: boolean;
  items: { name: string; qty: number; sugar: string | null; note: string | null }[];
};

const WARN_MIN = 5; // بعد 5 دقايق الكارت يصفّر
const LATE_MIN = 10; // بعد 10 دقايق يحمرّ

const COLUMNS = [
  { key: "new", title: "جديد", next: { to: "preparing" as const, label: "ابدأ" } },
  { key: "preparing", title: "يتجهز", next: { to: "ready" as const, label: "جاهز" } },
  { key: "ready", title: "جاهز", next: null },
] as const;

// شاشة المطبخ: الطلب يوصل لحظياً، أقدم طلب فوق، وزرار وحد للخطوة الجاية
export function KitchenBoard({ slug, tenantId, orders }: { slug: string; tenantId: string; orders: KitchenOrder[] }) {
  const [started, setStarted] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const known = useRef(new Set(orders.map((o) => o.id)));

  // الساعة للعدّادات (كل 15 ثانية كفاية)
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 15_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, []);

  const onEvent = useCallback((e: OrderEvent) => {
    if (e.type === "new" && !known.current.has(e.id)) {
      known.current.add(e.id);
      playNewOrder();
      setFlash(e.number);
      setTimeout(() => setFlash(null), 4000);
    }
  }, []);
  useLiveOrders(tenantId, onEvent);

  if (!started) {
    return (
      <div className="grid place-items-center gap-4 rounded-[var(--radius-card)] border border-line bg-card p-8 text-center">
        <span className="grid size-16 place-items-center rounded-2xl bg-sky-50 text-sky-700"><ChefHat className="size-8" /></span>
        <div>
          <h2 className="font-display text-xl font-bold">شاشة المطبخ</h2>
          <p className="mt-1 text-ink-3">دوس عشان تبدأ. هيوصلك صوت مع كل طلب جديد.</p>
        </div>
        <Button size="xl" className="w-full max-w-xs" onClick={() => { unlockSound(); setStarted(true); }}>
          <Volume2 /> ابدأ الشغل
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <AnimatePresence>
        {flash !== null ? (
          <motion.div key="flash" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} role="status"
            className="flex items-center justify-center gap-2 rounded-2xl bg-sky-700 p-4 text-lg font-bold text-white">
            <BellRing className="size-6" /> طلب جديد <span className="num">#{flash}</span>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => {
          const list = orders.filter((o) => o.status === col.key).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          return (
            <section key={col.key} className="grid content-start gap-3">
              <h2 className="flex items-center gap-2 px-1 font-display text-lg font-bold">
                {col.title} <span className="num rounded-full bg-muted px-2.5 text-sm text-ink-3">{list.length}</span>
              </h2>
              {list.length === 0 ? <p className="rounded-2xl border-2 border-dashed border-line p-6 text-center text-sm text-ink-3">مفيش</p> : null}
              <AnimatePresence initial={false}>
                {list.map((o) => (
                  <motion.div key={o.id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}>
                    <Ticket slug={slug} o={o} now={now} next={col.next} />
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

function Ticket({ slug, o, now, next }: { slug: string; o: KitchenOrder; now: number | null; next: { to: "preparing" | "ready"; label: string } | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const mins = now ? Math.max(0, Math.floor((now - new Date(o.createdAt).getTime()) / 60_000)) : 0;
  const late = o.status !== "ready" && mins >= LATE_MIN;
  const warn = o.status !== "ready" && !late && mins >= WARN_MIN;
  const car = [o.carType, o.carColor].filter(Boolean).join(" · ");

  return (
    <article className={cn("grid gap-3 rounded-[var(--radius-card)] border-2 bg-card p-4 shadow-[var(--shadow-card)]",
      late ? "border-bad bg-bad-bg" : warn ? "border-amber-400 bg-amber-50" : o.status === "ready" ? "border-good/40" : "border-transparent")}>
      <header className="flex items-center gap-2">
        <span className="num font-display text-3xl font-bold">#{o.number}</span>
        {car ? <span className="truncate text-sm font-semibold text-ink-2">{car}</span> : null}
        <span className={cn("num ms-auto shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-sm font-bold", late ? "bg-bad text-white" : warn ? "bg-amber-400 text-ink" : "bg-muted text-ink-3")}>
          {now ? (mins >= 60 ? `${Math.floor(mins / 60)} س ${mins % 60} د` : `${mins} د`) : "…"}
        </span>
      </header>
      <ul className="grid gap-2">
        {o.items.map((i, k) => (
          <li key={k} className="grid gap-0.5">
            <p className="text-lg leading-snug"><b className="num font-display">{i.qty}×</b> <span className="font-semibold">{i.name}</span></p>
            {i.sugar && i.sugar !== "normal" ? (
              <span className="justify-self-start rounded-md bg-amber-200 px-2 py-0.5 text-sm font-bold text-amber-900">سكر {SUGAR_LABEL[i.sugar as keyof typeof SUGAR_LABEL]}</span>
            ) : null}
            {i.note ? <span className="justify-self-start rounded-md bg-sky-100 px-2 py-0.5 text-sm font-semibold text-sky-900">«{i.note}»</span> : null}
          </li>
        ))}
      </ul>
      {o.note ? <p className="rounded-lg bg-sky-50 p-2 text-sm text-ink-2">{o.note}</p> : null}
      {o.offline ? (
        <p className="flex items-center gap-1.5 justify-self-start rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">
          <CloudOff className="size-3.5" /> اتعمل وقت ما النت كان قاطع · يمكن اتعمل خلاص
        </p>
      ) : null}
      {next ? (
        <Button size="xl" variant={o.status === "new" ? "secondary" : "default"} disabled={pending}
          onClick={() => start(async () => { setError(null); const r = await advanceOrder(slug, o.id, next.to); if (r.error) setError(r.error); })}>
          {pending ? <LoaderCircle className="animate-spin" /> : null} {next.label}
        </Button>
      ) : (
        <p className="text-center text-sm font-semibold text-good">مستني المندوب يسلّمه</p>
      )}
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
    </article>
  );
}
