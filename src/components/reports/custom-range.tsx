"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet } from "@/components/ui/sheet";
import { Choice } from "@/components/kit";
import { reportQuery, shortDay, type Range } from "@/lib/reports";

/** فترة من اختيار المالك: من يوم إلى يوم */
export function CustomRange({ path, range, max, truck, keep }: { path: string; range: Range; max: string; truck: string | null; keep: Record<string, string> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(range.from), [to, setTo] = useState(range.to);
  const on = range.key === "custom";
  return (
    <>
      <Choice role="checkbox" on={on} onClick={() => { setFrom(range.from); setTo(range.to); setOpen(true); }}>
        <CalendarRange aria-hidden className="size-4.5" /> {on ? <span className="num">{shortDay(range.from)} – {shortDay(range.to)}</span> : "فترة ثانية"}
      </Choice>
      {open ? (
        <Sheet title="اختر الفترة" onClose={() => setOpen(false)}>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setOpen(false); router.push(`${path}?${reportQuery({ key: "custom", from, to }, truck, keep)}`, { scroll: false }); }}>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5"><Label htmlFor="r-from">من يوم</Label><Input id="r-from" type="date" required max={max} value={from} onChange={(e) => setFrom(e.target.value)} /></div>
              <div className="grid gap-1.5"><Label htmlFor="r-to">إلى يوم</Label><Input id="r-to" type="date" required max={max} value={to} onChange={(e) => setTo(e.target.value)} /></div>
            </div>
            <p className="text-sm text-ink-3">أطول فترة سنة وحدة.</p>
            <Button type="submit" size="xl">اعرض التقرير</Button>
          </form>
        </Sheet>
      ) : null}
    </>
  );
}
