import Link from "next/link";
import { cn } from "@/lib/utils";

export const PERIODS = [7, 30, 90] as const;
export function parsePeriod(v: unknown): (typeof PERIODS)[number] {
  const n = Number(v);
  return (PERIODS as readonly number[]).includes(n) ? (n as (typeof PERIODS)[number]) : 30;
}

export function PeriodChips({ href, active }: { href: (d: number) => string; active: number }) {
  return (
    <nav className="flex gap-1 rounded-2xl bg-muted p-1" aria-label="الفترة">
      {PERIODS.map((d) => (
        <Link key={d} href={href(d)} aria-current={active === d ? "page" : undefined}
          className={cn("flex min-h-12 items-center gap-1 rounded-xl px-4 text-sm font-semibold transition-colors", active === d ? "bg-card text-sky-800 shadow-sm" : "text-ink-2 hover:bg-card/60")}>
          <span className="num">{d}</span> يوم
        </Link>
      ))}
    </nav>
  );
}
