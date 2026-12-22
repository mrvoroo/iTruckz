"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleHelp, CirclePlay, GraduationCap, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useBase } from "@/hooks/use-base";
import { cn } from "@/lib/utils";
import { HELP, type HelpTopic } from "@/lib/help";

/** علامة «؟»: سطور قليلة عن الشاشة المفتوحة، وفيديو وواتساب لو موجودين. ما تنادي السيرفر */
export function HelpButton({ topic, whatsapp, className }: { topic: HelpTopic; whatsapp?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const base = useBase();
  const h = HELP[topic];
  return (
    <>
      <button type="button" aria-label="مساعدة" aria-haspopup="dialog" onClick={() => setOpen(true)} className={cn("grid size-12 shrink-0 place-items-center rounded-xl text-ink-3 transition-colors hover:bg-muted", className)}>
        <CircleHelp aria-hidden className="size-6" />
      </button>
      {open ? (
        <Sheet title={h.title} onClose={() => setOpen(false)}>
          <ol className="grid gap-3">
            {h.lines.map((l, i) => (
              <li key={l} className="flex items-start gap-3 text-lg leading-relaxed">
                <span aria-hidden className="num grid size-8 shrink-0 place-items-center rounded-full bg-sky-100 font-display font-bold text-sky-800">{i + 1}</span> {l}
              </li>
            ))}
          </ol>
          {h.video ? <Button asChild size="lg" variant="secondary"><a href={h.video} target="_blank" rel="noreferrer"><CirclePlay /> شوف الفيديو</a></Button> : null}
          {h.link ? <Button asChild size="lg" variant="secondary"><Link href={base + h.link.href} prefetch={false}><GraduationCap /> {h.link.label}</Link></Button> : null}
          {whatsapp ? (
            <Button asChild size="lg" className="bg-good text-white hover:bg-good/90">
              <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`السلام عليكم، عندي سؤال عن شاشة «${h.title}»`)}`} target="_blank" rel="noreferrer"><MessageCircle /> كلّمنا على واتساب</a>
            </Button>
          ) : null}
        </Sheet>
      ) : null}
    </>
  );
}
