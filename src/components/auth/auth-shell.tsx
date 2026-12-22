import type { ReactNode } from "react";
import Link from "next/link";
import { Help } from "@/components/help/help";
import type { HelpTopic } from "@/lib/help";
import { Awning, BrandMark } from "@/components/kit";

// إطار الدخول والتسجيل: شباك الترك بالليل. الكرت هو الشباك، وفوقه المظلة
export function AuthShell({ title, subtitle, children, footer, help }: { help?: HelpTopic; title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="relative flex min-h-dvh flex-col items-center overflow-hidden bg-night-900 px-4 pb-10 pt-8 sm:justify-center">
      {/* نور الشباك */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_32rem_at_50%_22%,rgb(251_178_36/0.20),transparent_70%)]" />
      <div className="relative w-full max-w-md">
        {help ? <Help topic={help} className="absolute end-0 top-0 text-night-ink hover:bg-white/10" /> : null}
        <Link href="/" className="mx-auto mb-7 flex min-h-12 w-fit items-center gap-2.5 rounded-xl font-display text-2xl font-bold text-white">
          <BrandMark /> iTruckz
        </Link>
        <div className="relative">
          <Awning className="absolute -inset-x-2 -top-1 z-10 h-11 w-auto rounded-t-xl drop-shadow-lg" />
          <div className="rounded-[var(--radius-card)] bg-card px-5 pb-6 pt-16 shadow-2xl shadow-black/40 sm:px-7">
            <h1 className="font-display text-[1.75rem] font-bold leading-tight text-ink">{title}</h1>
            {subtitle ? <p className="mt-1.5 text-ink-3">{subtitle}</p> : null}
            <div className="mt-6">{children}</div>
          </div>
        </div>
        {footer ? <div className="mt-6 text-center text-sm leading-relaxed text-night-ink-2 [&_a]:inline-flex [&_a]:min-h-12 [&_a]:items-center [&_a]:font-semibold [&_a]:text-white [&_a]:underline [&_a]:underline-offset-4">{footer}</div> : null}
      </div>
    </main>
  );
}
