"use client";

import { useTransition } from "react";
import Link from "next/link";
import { Check, ChevronLeft, GraduationCap, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/kit";
import { cn } from "@/lib/utils";
import { safely } from "@/lib/safely";
import type { FirstStep } from "@/lib/first-steps";
import { closeFirstSteps } from "@/app/t/[slug]/manage-actions";

/** خلّص خطوة وهو جاي من «ابدأ من هنا»: يكمّل للجاية من غير ما يرجع للرئيسية */
export function NextStep({ href, done, next }: { href: string; done: string; next: string }) {
  return (
    <div role="status" className="grid gap-3 rounded-[var(--radius-card)] bg-good-bg p-4 lg:col-span-2">
      <p className="flex items-center gap-2 font-display text-lg font-bold text-good"><Check aria-hidden className="size-6" strokeWidth={3} /> {done}</p>
      <Button asChild size="xl" variant="sun"><Link href={href}>{next} <ChevronLeft /></Link></Button>
    </div>
  );
}

/** «ابدأ من هنا»: ثلاث خطوات، والجاية وحدها ملوّنة. يختفي لما تخلص أو يقفله */
export function FirstSteps({ slug, base, steps }: { slug: string; base: string; steps: FirstStep[] }) {
  const [pending, start] = useTransition();
  const current = steps.findIndex((s) => !s.done);
  const left = steps.filter((s) => !s.done).length;
  if (pending) return null;
  return (
    <Card className="p-4 sm:p-5">
      <section aria-labelledby="first" className="grid gap-3">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 px-1">
            <h2 id="first" className="font-display text-xl font-bold">ابدأ من هنا</h2>
            <p className="text-sm text-ink-3">{left === 1 ? "باقي خطوة وحدة" : left === 2 ? "باقي خطوتين" : "ثلاث خطوات وتبيع"}</p>
          </div>
          <Button type="button" size="icon" variant="ghost" aria-label="اقفل «ابدأ من هنا»" onClick={() => start(async () => { await safely(closeFirstSteps(slug)); })}><X /></Button>
        </div>
        <ol className="grid gap-2.5 sm:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.key}>
              <Link href={s.href} aria-current={i === current ? "step" : undefined}
                className={cn("flex h-full min-h-18 items-center gap-3 rounded-2xl p-3.5 transition-transform duration-150 active:scale-[0.98]",
                  i === current ? "bg-saffron-200 text-saffron-900 ring-2 ring-saffron-400" : "bg-muted")}>
                <span className={cn("num grid size-9 shrink-0 place-items-center rounded-full font-display font-bold", s.done ? "bg-good text-white" : i === current ? "bg-saffron-900 text-saffron-200" : "bg-card text-ink-2")}>
                  {s.done ? <Check aria-label="تم" className="size-5" strokeWidth={3} /> : i + 1}
                </span>
                <span className="min-w-0 flex-1"><b className="block font-display text-lg font-bold leading-snug">{s.title}</b><span className={cn("block text-sm leading-snug", i !== current && "text-ink-2")}>{s.text}</span></span>
                {i === current ? <ChevronLeft aria-hidden className="size-5 shrink-0" /> : null}
              </Link>
            </li>
          ))}
        </ol>
        <Button asChild variant="ghost" className="justify-self-start px-2 text-sky-700"><Link href={`${base}/train`} prefetch={false}><GraduationCap /> جرّب البيع في وضع التدريب، ما ينحسب</Link></Button>
      </section>
    </Card>
  );
}
