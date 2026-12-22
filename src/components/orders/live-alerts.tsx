"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Ban, BellRing, CircleDollarSign, PackageCheck, PlusCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLiveOrders, type OrderEvent } from "@/hooks/use-live-orders";
import { playNewOrder, playReady, unlockSound } from "@/lib/sound";

type Snap = { id: string; status: string; paymentStatus: string };
type Toast = { key: number; kind: "new" | "ready" | "paid" | "delivered" | "cancelled"; number: number | null };

const KIND: Record<Toast["kind"], { text: string; icon: typeof BellRing; tone: string }> = {
  new: { text: "طلب جديد", icon: PlusCircle, tone: "bg-sky-700 text-white" },
  ready: { text: "جاهز للتسليم", icon: BellRing, tone: "bg-good text-white" },
  paid: { text: "اندفع", icon: CircleDollarSign, tone: "bg-card text-ink ring-1 ring-line" },
  delivered: { text: "تم التسليم", icon: PackageCheck, tone: "bg-card text-ink ring-1 ring-line" },
  cancelled: { text: "انلغى", icon: Ban, tone: "bg-bad text-white" },
};

/**
 * التحديث اللحظي + التنبيهات (مرة وحدة في كل صفحة).
 * المندوب: صوت وتنبيه لما طلب يجهز · المدير: تنبيه بكل حدث (جديد، جاهز، اتدفع، اتسلّم، اتلغى).
 */
export function LiveAlerts({ tenantId, role, initial }: { tenantId: string; role: string; initial: Snap[] }) {
  const manager = role === "owner" || role === "admin";
  const state = useRef(new Map(initial.map((o) => [o.id, o])));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  // الصوت يتفتح مع أول لمسة في الصفحة (شرط آيفون وأندرويد)
  useEffect(() => {
    const unlock = () => unlockSound();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  const push = useCallback((kind: Toast["kind"], number: number | null) => {
    const key = ++seq.current;
    setToasts((t) => [...t.slice(-2), { key, kind, number }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.key !== key)), 5000);
  }, []);

  const onEvent = useCallback((e: OrderEvent) => {
    const prev = state.current.get(e.id);
    state.current.set(e.id, { id: e.id, status: e.status, paymentStatus: e.paymentStatus });
    if (e.type === "new") {
      if (manager && !prev) { push("new", e.number); playNewOrder(); }
      return;
    }
    if (e.status === "ready" && prev?.status !== "ready") { push("ready", e.number); playReady(); return; }
    if (!manager) return;
    if (e.status === "delivered" && prev?.status !== "delivered") push("delivered", e.number);
    else if (e.status === "cancelled" && prev?.status !== "cancelled") push("cancelled", e.number);
    else if (e.paymentStatus === "paid" && prev && prev.paymentStatus !== "paid") push("paid", e.number);
  }, [manager, push]);

  useLiveOrders(tenantId, onEvent);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-20 z-30 mx-auto grid max-w-md gap-2 px-4" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const k = KIND[t.kind];
          return (
            <motion.div key={t.key} initial={{ opacity: 0, y: -12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }}
              className={cn("pointer-events-auto flex items-center gap-3 rounded-2xl px-4 py-3 font-semibold shadow-lg", k.tone)}>
              <k.icon className="size-5 shrink-0" />
              <span className="flex-1">طلب <span className="num">#{t.number ?? "?"}</span> {k.text}</span>
              <button type="button" aria-label="إخفاء" onClick={() => setToasts((x) => x.filter((y) => y.key !== t.key))}><X className="size-4" /></button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

