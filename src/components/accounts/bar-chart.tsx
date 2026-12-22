"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export type Bar = { key: string; label: string; value: number; tip: string };

/**
 * peak: أعلى عمود رقمه مكتوب من غير ما حد يلمس (الجوال مفيهوش hover).
 * أعمدة بلون واحد (حجم مش هوية). كل عمود ياخد hover/focus ويظهر رقمه،
 * والجدول المخفي بيخلي الأرقام متاحة لقارئ الشاشة من غير hover.
 */
export function BarChart({ bars, title, labelEvery = 1, height = 140, peak }: { bars: Bar[]; title: string; labelEvery?: number; height?: number; peak?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const top = peak && bars.some((b) => b.value > 0) ? bars.findIndex((b) => b.value === max) : -1;
  const shown = active ?? (top >= 0 ? top : null);
  const cur = shown !== null ? bars[shown] : null;

  return (
    <figure className="grid gap-2">
      <div className="relative" style={{ height }} onPointerLeave={() => setActive(null)}>
        {/* الرقم اللي عليه الإيد */}
        <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 -top-1 z-10 flex justify-center transition-opacity", cur ? "opacity-100" : "opacity-0")}>
          {cur ? (
            <span className="rounded-lg bg-ink px-2.5 py-1 text-xs text-white shadow">
              {active === null ? "الأعلى: " : ""}<b dir="rtl" className="font-display text-sm tabular-nums">{cur.tip}</b> <span className="text-white/80">· <bdi>{cur.label}</bdi></span>
            </span>
          ) : null}
        </div>
        <div className="absolute inset-0 flex items-end gap-0.5 border-b border-line pt-7" dir="ltr">
          {bars.map((b, i) => (
            <button key={b.key} type="button" aria-label={`${b.label}: ${b.tip}`}
              onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
              className="group flex h-full min-w-0 flex-1 items-end outline-none">
              <span className={cn("mx-auto block w-full max-w-12 rounded-t-md transition-colors",
                b.value > 0 ? (shown === i ? "bg-sky-800" : "bg-sky-600 group-focus-visible:bg-sky-800") : "bg-transparent")}
                style={{ height: b.value > 0 ? `${Math.max(3, (b.value / max) * 100)}%` : 0 }} />
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-0.5 text-[10px] text-ink-3" dir="ltr" aria-hidden>
        {bars.map((b, i) => (
          <span key={b.key} className="flex min-w-0 flex-1 justify-center overflow-visible whitespace-nowrap tabular-nums">{i % labelEvery === 0 ? <bdi dir="auto">{b.label}</bdi> : ""}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>{bars.map((b) => <tr key={b.key}><th>{b.label}</th><td>{b.tip}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
