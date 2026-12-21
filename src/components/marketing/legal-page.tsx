import Link from "next/link";
import { ChevronRight, Truck } from "lucide-react";

export type LegalSection = { title: string; body: string[] };

// صفحة قانونية بسيطة (الشروط / الخصوصية)
export function LegalPage({ title, updated, intro, sections }: { title: string; updated: string; intro: string; sections: LegalSection[] }) {
  return (
    <main className="mx-auto grid max-w-2xl gap-6 px-5 py-8">
      <Link href="/" className="inline-flex items-center gap-2 font-display text-lg font-bold">
        <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 text-white"><Truck className="size-4.5" /></span> iTruckz
      </Link>
      <header>
        <h1 className="font-display text-3xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-ink-3">آخر تحديث: {updated}</p>
        <p className="mt-4 leading-loose text-ink-2">{intro}</p>
      </header>
      {sections.map((s, i) => (
        <section key={s.title} className="grid gap-2">
          <h2 className="flex items-center gap-2.5 font-display text-xl font-bold">
            <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-sky-100 text-sm text-sky-800">{i + 1}</span> {s.title}
          </h2>
          {s.body.map((p, k) => <p key={k} className="leading-loose text-ink-2">{p}</p>)}
        </section>
      ))}
      <Link href="/" className="inline-flex items-center gap-1 text-sm font-semibold text-sky-700"><ChevronRight className="size-4" /> الرئيسية</Link>
    </main>
  );
}
