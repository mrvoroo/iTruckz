"use client";

import { useState, type ReactNode } from "react";
import { History, SearchX } from "lucide-react";
import { cn } from "@/lib/utils";
import { Choice, EmptyState, listCard } from "@/components/kit";

export type ActivityGroup = "orders" | "cash" | "setup";
export type ActivityItem = { id: number; group: ActivityGroup; tone?: "bad" | "warn"; icon: ReactNode; text: string; who: string; day: string; time: string };
type Filter = "all" | "watch" | ActivityGroup;
const FILTERS: [Filter, string][] = [["all", "الكل"], ["watch", "يحتاج نظرة"], ["cash", "الفلوس"], ["orders", "الطلبات"], ["setup", "الإعدادات"]];

/** السجل: يوم تحت يوم، والفلتر يوصلك للي يهمك بلمسة */
export function ActivityFeed({ items }: { items: ActivityItem[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  if (!items.length) return <EmptyState icon={History} title="ما صار شي للحين" text="أول طلب أو تعديل بيطلع هنا، ومعه الاسم والوقت." />;
  const shown = items.filter((x) => filter === "all" || (filter === "watch" ? Boolean(x.tone) : x.group === filter));
  const days = [...new Set(shown.map((x) => x.day))];
  return (
    <div className="grid min-w-0 gap-5">
      <div role="radiogroup" aria-label="نوع العمليات" className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none]">
        {FILTERS.map(([k, l]) => <Choice key={k} on={filter === k} onClick={() => setFilter(k)}>{l}</Choice>)}
      </div>
      {!shown.length ? <EmptyState icon={SearchX} title="ما فيه شي هنا" text="جرّب نوع ثاني." /> : null}
      {days.map((d) => (
        <section key={d} className="grid gap-2">
          <h2 className="px-1 font-display text-lg font-bold">{d}</h2>
          <ol className={listCard}>
            {shown.filter((x) => x.day === d).map((x) => (
              <li key={x.id} className="flex items-start gap-3 px-4 py-3">
                <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-xl", x.tone === "bad" ? "bg-bad-bg text-bad" : x.tone === "warn" ? "bg-warn-bg text-warn" : "bg-sky-100 text-sky-800")}>{x.icon}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">{x.text}</p>
                  <p className="mt-0.5 text-sm text-ink-3">{x.who} · {x.time}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
