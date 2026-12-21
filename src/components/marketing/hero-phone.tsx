"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { BellRing, Check } from "lucide-react";

// شاشة جوال صغيرة: طلبات بتوصل المطبخ وبتجهز (الحركة الوحيدة الكبيرة في الصفحة)
const ORDERS = [
  { car: "كامري · أبيض", items: "2× كرك زعفران", plate: "ابج 1234" },
  { car: "هايلكس · فضي", items: "1× شاي حليب · 1× شباتي", plate: "دهـ 552" },
  { car: "يوكن · أسود", items: "3× كرك", plate: "سعد 908" },
  { car: "أكسنت · أحمر", items: "1× قهوة · 2× كرك", plate: "حطي 77" },
];

export function HeroPhone() {
  const reduce = useReducedMotion();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setTick((v) => v + 1), 2200);
    return () => clearInterval(t);
  }, [reduce]);

  // الأحدث فوق (جديد)، وتحت (جاهز) بيمشي مع اللفة الجاية
  const list = [2, 1, 0].map((i) => ({ o: ORDERS[(tick + i) % ORDERS.length], key: tick + i }));

  return (
    <div className="relative mx-auto w-[260px] select-none" aria-hidden>
      <div className="absolute -inset-10 -z-10 rounded-full bg-sky-400/30 blur-3xl" />
      <div className="rounded-[2.6rem] border-[10px] border-slate-900 bg-slate-50 p-3 shadow-2xl shadow-sky-950/40">
        <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-slate-300" />
        <div className="mb-3 flex items-center justify-between px-1">
          <span className="font-display text-sm font-bold text-slate-900">المطبخ</span>
          <span className="flex items-center gap-1 rounded-full bg-sky-700 px-2 py-0.5 text-[10px] font-bold text-white"><BellRing className="size-3" /> طلب جديد</span>
        </div>
        <div className="grid h-[300px] content-start gap-2 overflow-hidden">
          <AnimatePresence initial={false} mode="popLayout">
            {list.map(({ o, key }, i) => (
              <motion.div key={key} layout
                initial={reduce ? false : { opacity: 0, y: -24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }}
                transition={{ type: "spring", stiffness: 260, damping: 26 }}
                className={`rounded-2xl border-2 bg-white p-3 text-start shadow-sm ${i === 2 ? "border-emerald-300" : i === 0 ? "border-sky-300" : "border-transparent"}`}>
                <div className="flex items-center gap-2">
                  <span className="num font-display text-lg font-bold text-slate-900">#{41 + key}</span>
                  <span className="truncate text-[11px] font-semibold text-slate-500">{o.car}</span>
                  <span className={`ms-auto rounded-full px-2 py-0.5 text-[10px] font-bold ${i === 2 ? "bg-emerald-100 text-emerald-700" : i === 1 ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"}`}>
                    {i === 2 ? <span className="flex items-center gap-0.5"><Check className="size-3" /> جاهز</span> : i === 1 ? "يتجهز" : "جديد"}
                  </span>
                </div>
                <p className="mt-1 text-xs font-semibold text-slate-700">{o.items}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">{o.plate}</p>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
