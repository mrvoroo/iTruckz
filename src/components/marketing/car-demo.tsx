"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const COLORS = [
  { name: "أبيض", hex: "#ffffff" }, { name: "فضي", hex: "#c7ccd1" }, { name: "أسود", hex: "#1a2430", dark: true }, { name: "أحمر", hex: "#c62828", dark: true }, { name: "أزرق", hex: "#1e4fd8", dark: true },
];
const TYPES = ["كامري", "هايلكس", "يوكن"];

/** جرّبها: تختار السيارة ولونها مثل شاشة الطلب بالضبط */
export function CarDemo() {
  const [color, setColor] = useState(0);
  const [type, setType] = useState(0);
  return (
    <div className="grid gap-4 rounded-[var(--radius-card)] bg-background p-4 sm:p-5">
      <div className="flex items-end justify-between gap-3">
        <svg viewBox="0 0 220 84" className="w-44 shrink-0 sm:w-52" aria-hidden>
          <ellipse cx="110" cy="76" rx="98" ry="6" fill="#08202f" opacity=".12" />
          <path d="M12 58c-4-12 0-20 14-23l28-5 22-19c4-3 8-4 13-4h44c5 0 9 2 12 5l20 20 34 5c13 2 17 10 15 23-1 5-4 7-9 7H22c-5 0-8-3-10-9Z" fill={COLORS[color].hex} stroke="#08202f" strokeWidth="3" className="transition-[fill] duration-200" />
          <path d="m66 31 16-14c3-2 5-3 8-3h15v18l-39 1Zm46-17h20c4 0 6 1 9 4l14 14-43 .5V14Z" fill="#123a52" />
          <circle cx="54" cy="64" r="14" fill="#08202f" /><circle cx="54" cy="64" r="6" fill="#dbe5ee" /><circle cx="166" cy="64" r="14" fill="#08202f" /><circle cx="166" cy="64" r="6" fill="#dbe5ee" />
          <path d="M13 44h10" stroke="#fbb224" strokeWidth="5" strokeLinecap="round" /><path d="M206 45h-8" stroke="#e5484d" strokeWidth="5" strokeLinecap="round" />
        </svg>
        <p aria-live="polite" className="pb-2 text-end font-display text-lg font-bold leading-snug">{TYPES[type]}<br /><span className="text-ink-3">{COLORS[color].name}</span></p>
      </div>
      <div className="flex gap-2" role="radiogroup" aria-label="نوع السيارة">
        {TYPES.map((t, i) => (
          <button key={t} type="button" role="radio" aria-checked={type === i} onClick={() => setType(i)}
            className={cn("h-12 flex-1 rounded-full border-2 text-sm font-semibold transition-colors duration-150", type === i ? "border-sky-700 bg-sky-700 text-white" : "border-line bg-card text-ink-2 hover:border-sky-200")}>{t}</button>
        ))}
      </div>
      <div className="flex justify-between gap-1" role="radiogroup" aria-label="لون السيارة">
        {COLORS.map((c, i) => (
          <button key={c.name} type="button" role="radio" aria-checked={color === i} aria-label={c.name} onClick={() => setColor(i)} className="grid size-12 place-items-center rounded-full">
            <span className={cn("grid size-10 place-items-center rounded-full border-2 transition-transform duration-150", color === i ? "scale-110 border-sky-700" : "border-input")} style={{ background: c.hex }}>
              {color === i ? <Check className={cn("size-5", c.dark ? "text-white" : "text-ink")} strokeWidth={3} /> : null}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
