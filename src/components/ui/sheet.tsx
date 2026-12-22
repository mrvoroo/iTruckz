"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/** ورقة من تحت (وفي نص الشاشة من التابلت وفوق): <dialog> أصلي، فالتركيز محبوس جواها وزرار الرجوع وEsc يقفلوها. footer ثابت تحت */
export function Sheet({ title, onClose, children, footer, className }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
      className={cn("sheet fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[88dvh] w-full max-w-xl overflow-hidden rounded-t-3xl md:inset-0 md:m-auto md:h-fit md:rounded-3xl bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50", className)}>
      <div className="flex max-h-[88dvh] flex-col">
        <header className="flex items-center gap-2 ps-5 pe-2 pt-3 pb-1">
          <h2 className="min-w-0 flex-1 font-display text-xl font-bold">{title}</h2>
          <Button type="button" size="icon" variant="ghost" aria-label="إغلاق" onClick={() => ref.current?.close()}><X /></Button>
        </header>
        <div className="grid min-h-0 flex-1 auto-rows-max content-start gap-4 overflow-y-auto overscroll-contain px-5 pt-1 pb-5">{children}</div>
        {footer ? <footer className="border-t border-line px-5 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">{footer}</footer> : null}
      </div>
    </dialog>
  );
}
