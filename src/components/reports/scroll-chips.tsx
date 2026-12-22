"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** صف الاختيارات: المختار يبان دايماً حتى لو آخر الصف (من غير ما الصفحة تتحرك) */
export function ScrollChips({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current, on = nav?.querySelector('[aria-current="page"], [aria-checked="true"]');
    if (!nav || !on) return;
    const a = on.getBoundingClientRect(), b = nav.getBoundingClientRect();
    if (a.left < b.left || a.right > b.right) nav.scrollBy({ left: a.left + a.width / 2 - (b.left + b.width / 2) });
  }, [children]);
  return <nav ref={ref} aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:-mx-5 sm:px-5">{children}</nav>;
}
