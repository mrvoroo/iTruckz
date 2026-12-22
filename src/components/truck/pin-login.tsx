"use client";

import { useState, useTransition } from "react";
import { AnimatePresence, motion, useAnimationControls } from "motion/react";
import { ArrowRight, Delete, LoaderCircle, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, Badge, EmptyState } from "@/components/kit";
import { pinLogin } from "@/app/t/[slug]/actions";
import type { StaffTile } from "@/lib/device";
import { safely } from "@/lib/safely";

export const ROLE_LABEL: Record<string, string> = { owner: "المالك", admin: "أدمن", runner: "مندوب", kitchen: "مطبخ" };
const ROLE_TONE = { admin: "muted", runner: "info", kitchen: "warn" } as const;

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
        const r = await safely(pinLogin(slug, who.id, next));
        if (r?.error) {
          setError(r.lockedUntil ? `${r.error} (لين ${new Date(r.lockedUntil).toLocaleTimeString("ar-SA", { hour: "numeric", minute: "2-digit" })})` : r.error);
          setPin("");
          void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.35 } });
        }
      });
    }
  };

  if (staff.length === 0) {
    return <EmptyState icon={Users} title="ما فيه موظفين على هذه العربة" text="صاحب العربة يضيفهم من صفحة «الموظفين»." />;
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!who ? (
        <motion.div key="pick" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid gap-3">
          <p className="text-center font-semibold text-ink-2">مين اللي بيشتغل الحين؟</p>
          <div className="grid grid-cols-2 gap-3">
            {staff.map((s) => (
              <motion.button
                key={s.id}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => { setWho(s); setPin(""); setError(null); }}
                className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-line bg-card p-4 transition-colors hover:border-sky-500 active:bg-sky-50"
              >
                <Avatar name={s.displayName} className="size-16 text-2xl" />
                <span className="font-display text-lg font-bold text-ink">{s.displayName}</span>
                <Badge tone={ROLE_TONE[s.role]}>{ROLE_LABEL[s.role]}</Badge>
              </motion.button>
            ))}
          </div>
        </motion.div>
      ) : (
        <motion.div key="pin" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="mx-auto grid w-full max-w-xs gap-5">
          <button type="button" onClick={() => setWho(null)} className="-my-2 inline-flex min-h-12 items-center gap-1 justify-self-start rounded-lg text-sm font-semibold text-sky-700">
            <ArrowRight className="size-4" /> مو أنا
          </button>
          <div className="grid justify-items-center gap-1 text-center">
            <Avatar name={who.displayName} className="mb-1 size-14 text-xl" />
            <p className="font-display text-xl font-bold">{who.displayName}</p>
            <p className="text-sm text-ink-3">اكتب رمزك</p>
          </div>
          <motion.div animate={shake} dir="ltr" className="flex justify-center gap-4" aria-live="polite" role="img" aria-label={`${pin.length} من 4`}>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={cn("size-5 rounded-full border-2 transition-[transform,background-color,border-color] duration-150", i < pin.length ? "scale-110 border-sky-700 bg-sky-700" : "border-input")} />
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
      className="num grid h-[4.5rem] place-items-center rounded-2xl bg-muted font-display text-3xl font-semibold text-ink transition-colors active:bg-sky-200"
    >
      {children}
    </motion.button>
  );
}
