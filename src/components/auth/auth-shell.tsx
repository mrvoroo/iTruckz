import type { ReactNode } from "react";
import Link from "next/link";
import { Truck } from "lucide-react";

// إطار صفحات الدخول والتسجيل: بسيط، في النص، ويشتغل على الجوال بيد وحدة
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-5 py-10">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-sky-100 to-transparent" />
      <div className="relative w-full max-w-sm">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2 font-display text-xl font-bold text-sky-900">
          <span className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-sky-500 to-sky-700 text-white shadow-lg shadow-sky-700/20">
            <Truck className="size-5" />
          </span>
          iTruckz
        </Link>
        <div className="rounded-[var(--radius-card)] border border-line bg-card p-6 shadow-[var(--shadow-card)]">
          <h1 className="font-display text-2xl font-bold text-ink">{title}</h1>
          {subtitle ? <p className="mt-1.5 text-ink-3">{subtitle}</p> : null}
          <div className="mt-6">{children}</div>
        </div>
        {footer ? <div className="mt-5 text-center text-sm text-ink-3">{footer}</div> : null}
      </div>
    </main>
  );
}
