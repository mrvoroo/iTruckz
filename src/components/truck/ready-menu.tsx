"use client";

import { useState, useTransition } from "react";
import { Check, LoaderCircle, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, IconTile } from "@/components/kit";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";
import { confirmPrices, loadReadyMenu } from "@/app/t/[slug]/manage-actions";
import { TRUCK_TYPES } from "./business-types";

/** المنيو فاضي: دوسة على نوع العربة تنزّل منيو كامل، ونوع التسجيل أول واحد */
export function ReadyMenu({ slug, businessType }: { slug: string; businessType: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const types = TRUCK_TYPES.filter((t) => t.value !== "other").sort((a, b) => Number(b.value === businessType) - Number(a.value === businessType));
  const load = (type: string) => {
    setBusy(type);
    start(async () => { setError(null); const r = await safely(loadReadyMenu(slug, type)); setError(r.error ?? null); });
  };
  return (
    <Card className="grid gap-4 lg:col-span-2">
      <div>
        <h2 className="font-display text-xl font-bold">منيو جاهز بضغطة</h2>
        <p className="mt-1 text-ink-2">اختر وش تبيع، وننزّل لك أصناف بأسعار مثال تعدّلها. أو أضف أصنافك بنفسك من تحت.</p>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {types.map((t) => (
          <button key={t.value} type="button" disabled={pending} onClick={() => load(t.value)}
            className="flex min-h-16 items-center gap-3 rounded-2xl border-2 border-line bg-card px-4 text-start font-semibold transition-colors hover:border-sky-300 active:bg-sky-50 disabled:opacity-60">
            {pending && busy === t.value ? <LoaderCircle aria-hidden className="size-6 shrink-0 animate-spin text-sky-700" /> : <t.icon aria-hidden className="size-6 shrink-0 text-sky-700" />} {t.label}
          </button>
        ))}
      </div>
      {error ? <ErrorNote text={error} /> : null}
    </Card>
  );
}

/** أسعار المنيو الجاهز مثال: لازم صاحب العربة يراجعها. تعديل السعر أو الزر هذا يشيل العلامة */
export function SamplePrices({ slug, count }: { slug: string; count: number }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!count) return null;
  return (
    <section aria-label="أسعار مثال" className="grid gap-3 rounded-[var(--radius-card)] bg-warn-bg p-4 ring-2 ring-saffron-300 lg:col-span-2">
      <div className="flex items-start gap-3">
        <IconTile icon={Tags} tone="warn" className="bg-card" />
        <p className="min-w-0 flex-1 text-ink-2">
          <b className="block font-display text-lg font-bold text-ink">الأسعار هذي مثال، راجعها قبل ما تبيع</b>
          اضغط على أي منتج وعدّل سعره وتكلفته. باقي <b className="num">{count}</b> {count > 2 && count < 11 ? "منتجات" : "منتج"}.
        </p>
      </div>
      <Button type="button" size="lg" className="w-full sm:w-auto sm:justify-self-start" disabled={pending}
        onClick={() => start(async () => { setError(null); const r = await safely(confirmPrices(slug)); setError(r.error ?? null); })}>
        {pending ? <LoaderCircle className="animate-spin" /> : <Check />} راجعتها، الأسعار صحيحة
      </Button>
      {error ? <ErrorNote text={error} /> : null}
    </section>
  );
}
