"use client";

import { RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/** الصفحة نفسها طاحت: وش صار ووش تسوي، من غير أي كود */
export function Oops({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto grid min-h-[70dvh] max-w-md place-content-center justify-items-center gap-4 p-6 text-center">
      <span aria-hidden className="grid size-20 place-items-center rounded-[26px] bg-warn-bg text-warn"><TriangleAlert className="size-10" /></span>
      <h1 className="font-display text-3xl font-bold">الصفحة ما فتحت</h1>
      <p className="text-lg text-ink-2">غالباً النت ضعيف. اضغط الزر وتفتح من جديد. طلباتك المحفوظة على الجهاز ما تضيع.</p>
      <Button type="button" size="xl" className="w-full" onClick={retry}><RotateCw /> افتحها من جديد</Button>
    </main>
  );
}
