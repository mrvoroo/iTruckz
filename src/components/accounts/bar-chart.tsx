"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export type Bar = { key: string; label: string; value: number; tip: string };

/**
 * أعمدة بلون واحد (حجم مش هوية). كل عمود ياخد hover/focus ويظهر رقمه،
 * والجدول المخفي بيخلي الأرقام متاحة لقارئ الشاشة من غير hover.
 */
export function BarChart({ bars, title, labelEvery = 1, height = 140 }: { bars: Bar[]; title: string; labelEvery?: number; height?: number }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const cur = active !== null ? bars[active] : null;

  return (
    <figure className="grid gap-2">
      <div className="relative" style={{ height }} onPointerLeave={() => setActive(null)}>
        {/* الرقم اللي عليه الإيد */}
        <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 -top-1 z-10 flex justify-center transition-opacity", cur ? "opacity-100" : "opacity-0")}>
          {cur ? (
            <span className="rounded-lg bg-ink px-2.5 py-1 text-xs text-white shadow">
              <b className="num font-display text-sm">{cur.tip}</b> <span className="text-white/70">· {cur.label}</span>
            </span>
          ) : null}
        </div>
        <div className="absolute inset-0 flex items-end gap-0.5 border-b border-line pt-7" dir="ltr">
          {bars.map((b, i) => (
            <button key={b.key} type="button" aria-label={`${b.label}: ${b.tip}`}
              onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
              className="group flex h-full min-w-0 flex-1 items-end outline-none">
              <span className={cn("mx-auto block w-full max-w-12 rounded-t-md transition-colors",
                b.value ? (active === i ? "bg-sky-800" : "bg-sky-600 group-focus-visible:bg-sky-800") : "bg-transparent")}
                style={{ height: b.value ? `${Math.max(3, (b.value / max) * 100)}%` : 0 }} />
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-0.5 text-[10px] text-ink-3" dir="ltr" aria-hidden>
        {bars.map((b, i) => (
          <span key={b.key} className="num flex min-w-0 flex-1 justify-center overflow-visible whitespace-nowrap">{i % labelEvery === 0 ? b.label : ""}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>{bars.map((b) => <tr key={b.key}><th>{b.label}</th><td>{b.tip}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
