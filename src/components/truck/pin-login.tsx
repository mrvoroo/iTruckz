"use client";

import { useState, useTransition } from "react";
import { AnimatePresence, motion, useAnimationControls } from "motion/react";
import { ArrowRight, Delete, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { pinLogin } from "@/app/t/[slug]/actions";
import type { StaffTile } from "@/lib/device";

export const ROLE_LABEL: Record<string, string> = { owner: "المالك", admin: "أدمن", runner: "مندوب", kitchen: "مطبخ" };
const ROLE_TONE: Record<string, string> = { admin: "bg-violet-100 text-violet-800", runner: "bg-sky-100 text-sky-800", kitchen: "bg-amber-100 text-amber-800" };

// دخول الموظف من جهاز العربة: يدوس على اسمه ← يكتب 4 أرقام
export function PinLogin({ slug, staff }: { slug: string; staff: StaffTile[] }) {
  const [who, setWho] = useState<StaffTile | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shake = useAnimationControls();

  const press = (d: string) => {
    if (pending || pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    setError(null);
    if (next.length === 4 && who) {
      start(async () => {
        const r = await pinLogin(slug, who.id, next);
        if (r?.error) {
          setError(r.lockedUntil ? `${r.error} (لحد ${new Date(r.lockedUntil).toLocaleTimeString("ar-SA", { hour: "numeric", minute: "2-digit" })})` : r.error);
          setPin("");
          void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.35 } });
        }
      });
    }
  };

  if (staff.length === 0) {
    return <p className="rounded-2xl bg-sky-50 p-4 text-center text-ink-2">مفيش موظفين على العربة دي لسه. المالك يضيفهم من «الموظفين».</p>;
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!who ? (
        <motion.div key="pick" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid gap-3">
          <p className="text-center font-semibold text-ink-2">مين بيشتغل؟</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {staff.map((s) => (
              <motion.button
                key={s.id}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => { setWho(s); setPin(""); setError(null); }}
                className="flex flex-col items-center gap-2 rounded-2xl border-2 border-line bg-card p-4 hover:border-sky-200"
              >
                <span className="grid size-14 place-items-center rounded-full bg-gradient-to-br from-sky-500 to-sky-700 font-display text-xl font-bold text-white">
                  {s.displayName.trim().charAt(0)}
                </span>
                <span className="font-semibold text-ink">{s.displayName}</span>
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", ROLE_TONE[s.role])}>{ROLE_LABEL[s.role]}</span>
              </motion.button>
            ))}
          </div>
        </motion.div>
      ) : (
        <motion.div key="pin" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="mx-auto grid w-full max-w-xs gap-5">
          <button type="button" onClick={() => setWho(null)} className="inline-flex items-center gap-1 justify-self-start text-sm font-semibold text-sky-700">
            <ArrowRight className="size-4" /> مش أنا
          </button>
          <div className="text-center">
            <p className="font-display text-xl font-bold">{who.displayName}</p>
            <p className="text-sm text-ink-3">اكتب رمزك</p>
          </div>
          <motion.div animate={shake} dir="ltr" className="flex justify-center gap-4" aria-live="polite" aria-label={`${pin.length} من 4`}>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={cn("size-4 rounded-full border-2 transition-colors", i < pin.length ? "border-sky-700 bg-sky-700" : "border-ink-3/40")} />
            ))}
          </motion.div>
          <p role="alert" className="min-h-5 text-center text-sm font-semibold text-bad">
            {pending ? <LoaderCircle className="mx-auto size-5 animate-spin text-sky-700" /> : error}
          </p>
          <div dir="ltr" className="grid grid-cols-3 gap-3">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
              <Key key={d} onClick={() => press(d)}>{d}</Key>
            ))}
            <span />
            <Key onClick={() => press("0")}>0</Key>
            <Key onClick={() => { setPin((p) => p.slice(0, -1)); setError(null); }} label="امسح">
              <Delete className="size-6" />
            </Key>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Key({ children, onClick, label }: { children: React.ReactNode; onClick: () => void; label?: string }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      onClick={onClick}
      aria-label={label}
      className="grid h-16 place-items-center rounded-2xl bg-card font-display text-2xl font-semibold text-ink shadow-[var(--shadow-card)] ring-1 ring-line active:bg-sky-50"
    >
      {children}
    </motion.button>
  );
}
