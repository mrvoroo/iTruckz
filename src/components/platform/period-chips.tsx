import Link from "next/link";
import { cn } from "@/lib/utils";

export const PERIODS = [7, 30, 90] as const;
export function parsePeriod(v: unknown): (typeof PERIODS)[number] {
  const n = Number(v);
  return (PERIODS as readonly number[]).includes(n) ? (n as (typeof PERIODS)[number]) : 30;
}

export function PeriodChips({ href, active }: { href: (d: number) => string; active: number }) {
  return (
    <div className="flex gap-2" role="tablist" aria-label="الفترة">
      {PERIODS.map((d) => (
        <Link key={d} href={href(d)} aria-current={active === d ? "page" : undefined}
          className={cn("h-9 rounded-full border-2 px-3.5 text-sm font-semibold leading-8", active === d ? "border-sky-600 bg-sky-50 text-sky-800" : "border-line bg-card text-ink-2")}>
          آخر {d} يوم
        </Link>
      ))}
    </div>
  );
}
