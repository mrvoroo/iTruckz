"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { LoaderCircle, Lock, Unlock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IconTile } from "@/components/kit";
import { openShift } from "@/app/t/[slug]/accounts-actions";
import { normalizeNumber } from "@/lib/validation";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

/** بداية الوردية: عدّ كاش البداية إجباري (صفر مقبول، بس يكتبه بنفسه) */
export function StartShiftForm({ slug, truckId, onOpened, title = "ابدأ الوردية", autoFocus }: {
  slug: string; truckId?: string; onOpened?: () => void; title?: string; autoFocus?: boolean;
}) {
  const [opening, setOpening] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = await safely(openShift(slug, opening, truckId));
          // مفتوحة من جهاز ثاني: المطلوب حصل، نكمّل
          if (r.error && !(r.code === "shift_already_open" && onOpened)) setError(r.error);
          else onOpened?.();
        });
      }}>
      <div className="flex items-center gap-3">
        <IconTile icon={Lock} className="size-12" />
        <div>
          <h2 className="font-display text-2xl font-bold leading-tight">{title}</h2>
          <p className="mt-0.5 text-sm text-ink-3">عدّ الكاش اللي في الدرج واكتبه. ما فيه كاش من غير وردية.</p>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="opening" className="text-base">كم كاش البداية في الدرج؟</Label>
        <Input id="opening" inputMode="decimal" dir="ltr" value={opening} autoFocus={autoFocus} onChange={(e) => setOpening(normalizeNumber(e.target.value))}
          placeholder="0" className="num h-18 text-center font-display text-4xl font-bold" />
      </div>
      <Button type="submit" size="xl" disabled={pending || opening === ""}>{pending ? <LoaderCircle className="animate-spin" /> : <Unlock />} ابدأ الوردية</Button>
      {error ? <ErrorNote text={error} /> : null}
    </form>
  );
}

/** نفس الشاشة فوق أي خطوة كاش احتاجت وردية. بعد الفتح الخطوة تكمل لوحدها */
export function StartShiftSheet({ slug, truckId, onClose, onOpened }: { slug: string; truckId?: string; onClose: () => void; onOpened: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label="ابدأ الوردية"
      className="sheet fixed inset-x-0 bottom-0 top-auto m-0 mx-auto w-full max-w-xl md:inset-0 md:m-auto md:h-fit md:rounded-3xl rounded-t-3xl bg-card p-5 pb-8 text-ink shadow-2xl backdrop:bg-black/50">
      <StartShiftForm slug={slug} truckId={truckId} onOpened={onOpened} title="الوردية ما بدأت" autoFocus />
      <Button type="button" variant="ghost" className="mt-2 w-full" onClick={() => ref.current?.close()}>رجوع</Button>
    </dialog>
  );
}
