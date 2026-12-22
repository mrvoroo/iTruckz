"use client";

import { useState, useTransition } from "react";
import { ArrowUp, CircleAlert, LoaderCircle, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet } from "@/components/ui/sheet";
import { Choice, EmptyState, Notice, listCard } from "@/components/kit";
import { normalizeNumber } from "@/lib/validation";
import { deleteOptionGroup, saveOptionGroup } from "@/app/t/[slug]/manage-actions";

export type OptionRow = { id: string | null; name: string; price: string; cost: string };
export type Group = { id: string | null; name: string; min: number; max: number; ask: boolean; options: OptionRow[]; productIds: string[] };

const row = (name = ""): OptionRow => ({ id: null, name, price: "", cost: "" });
// قوالب جاهزة: المالك يكتب الأسعار بس
const TEMPLATES: { label: string; hint: string; group: () => Group }[] = [
  { label: "الحجم", hint: "صغير، وسط، كبير", group: () => ({ id: null, name: "الحجم", min: 1, max: 1, ask: true, options: [row("صغير"), row("وسط"), row("كبير")], productIds: [] }) },
  { label: "الإضافات", hint: "جبن، بيض، بدون بصل", group: () => ({ id: null, name: "الإضافات", min: 0, max: 5, ask: true, options: [row("جبن زيادة"), row("بيض"), row("بدون بصل")], productIds: [] }) },
  { label: "السكر", hint: "عادي، زيادة، بدون", group: () => ({ id: null, name: "السكر", min: 1, max: 1, ask: false, options: [row("سكر عادي"), row("سكر زيادة"), row("ستيفيا"), row("بدون سكر")], productIds: [] }) },
  { label: "مجموعة ثانية", hint: "اكتبها بنفسك", group: () => ({ id: null, name: "", min: 0, max: 1, ask: true, options: [row(), row()], productIds: [] }) },
];

export const groupRule = (g: Pick<Group, "min" | "max" | "ask">) => (!g.ask ? "العادي يتحدد لحاله" : g.min > 0 ? "لازم يختار" : g.max > 1 ? `اختياري، لين ${g.max}` : "اختياري");

/** الأحجام والإضافات: مجموعة وحدة تنربط على أكثر من منتج */
export function OptionGroups({ slug, groups, products }: { slug: string; groups: Group[]; products: { id: string; name: string }[] }) {
  const [editing, setEditing] = useState<Group | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <section className="grid grid-cols-1 gap-3" aria-label="الأحجام والإضافات">
      <div className="flex items-center gap-2 px-1">
        <h2 className="flex-1 font-display text-lg font-bold">الأحجام والإضافات</h2>
        {groups.length && !adding ? <Button variant="ghost" className="text-sky-700" onClick={() => setAdding(true)}><Plus /> مجموعة</Button> : null}
      </div>
      {groups.length ? (
        <ul className={cn(listCard, "lg:grid lg:grid-cols-2 lg:divide-y-0")}>
          {groups.map((g) => (
            <li key={g.id}>
              <button type="button" onClick={() => setEditing(g)} className="flex min-h-16 w-full items-center gap-3 p-3 ps-4 text-start transition-colors hover:bg-sky-50/60">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{g.name}</span>
                  <span className="block truncate text-sm text-ink-3">{g.options.map((o) => o.name).join("، ")}</span>
                </span>
                <span className="shrink-0 text-end text-xs text-ink-3">{groupRule(g)}<br />على <span className="num">{g.productIds.length}</span> منتج</span>
              </button>
            </li>
          ))}
        </ul>
      ) : !adding ? (
        <EmptyState icon={SlidersHorizontal} title="عندك أحجام أو إضافات؟" text="سوّها مرة وحدة، وحطها على أي منتج.">
          <Button variant="secondary" onClick={() => setAdding(true)}><Plus /> أضف أول مجموعة</Button>
        </EmptyState>
      ) : null}
      {adding ? (
        <div className="grid grid-cols-2 gap-2">
          {TEMPLATES.map((t) => (
            <button key={t.label} type="button" onClick={() => { setAdding(false); setEditing(t.group()); }} className="grid min-h-16 content-center rounded-2xl border-2 border-line bg-card px-4 py-2 text-start transition-colors hover:border-sky-200">
              <span className="font-semibold">{t.label}</span><span className="text-sm text-ink-3">{t.hint}</span>
            </button>
          ))}
        </div>
      ) : null}
      {editing ? <GroupSheet key={editing.id ?? editing.name} slug={slug} initial={editing} products={products} onClose={() => setEditing(null)} /> : null}
    </section>
  );
}

type Rule = "must" | "optional" | "quiet";

function GroupSheet({ slug, initial, products, onClose }: { slug: string; initial: Group; products: { id: string; name: string }[]; onClose: () => void }) {
  const [name, setName] = useState(initial.name);
  const [rule, setRule] = useState<Rule>(!initial.ask ? "quiet" : initial.min > 0 ? "must" : "optional");
  const [max, setMax] = useState(initial.max);
  const [options, setOptions] = useState(() => initial.options.map((o) => ({ ...o, key: o.id ?? crypto.randomUUID() })));
  const [on, setOn] = useState(initial.productIds);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => { setError(null); const r = await fn().catch(() => ({ error: "ما فيه نت. جرّب مرة ثانية" })); if (r.error) setError(r.error); else onClose(); });
  const set = (key: string, patch: Partial<OptionRow>) => setOptions((os) => os.map((o) => (o.key === key ? { ...o, ...patch } : o)));
  const filled = options.filter((o) => o.name.trim());

  const save = () => run(() => saveOptionGroup(slug, {
    id: initial.id, name, ask: rule !== "quiet",
    min: rule === "optional" ? 0 : Math.max(1, initial.min), max: rule === "optional" ? Math.min(max, Math.max(1, filled.length)) : Math.max(1, initial.min, initial.max > 1 && rule === "must" ? initial.max : 1),
    options: filled.map((o) => ({ id: o.id, name: o.name, price: o.price || "0", cost: o.cost || "0" })), productIds: on,
  }));

  return (
    <Sheet title={initial.id ? `عدّل «${initial.name}»` : "مجموعة جديدة"} onClose={onClose} footer={
      <div className="flex gap-2">
        <Button type="submit" form="group" size="xl" className="flex-1" disabled={pending || !name.trim() || filled.length === 0}>{pending ? <LoaderCircle className="animate-spin" /> : null} احفظ</Button>
        {initial.id ? (
          <Button type="button" size="icon-lg" variant="ghost" aria-label="احذف المجموعة" disabled={pending} onClick={() => { if (confirm(`تحذف «${initial.name}» من كل المنتجات؟`)) run(() => deleteOptionGroup(slug, initial.id!)); }}><Trash2 className="text-bad" /></Button>
        ) : null}
      </div>
    }>
      <form id="group" className="grid gap-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="grid gap-2">
          <Label htmlFor="g-name" className="text-base">اسم المجموعة</Label>
          <Input id="g-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="مثلاً: نوع الخبز" />
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-base font-semibold">وقت الطلب</legend>
          <div className="grid gap-2" role="radiogroup" aria-label="وقت الطلب">
            {([["must", "لازم يختار واحد (مثل الحجم)"], ["optional", "اختياري (مثل الإضافات)"], ["quiet", "أول اختيار يتحدد لحاله (مثل السكر)"]] as const).map(([k, label]) => (
              <Choice key={k} on={rule === k} className="justify-start rounded-2xl" onClick={() => { setRule(k); if (k === "optional" && max === 1) setMax(5); }}>{label}</Choice>
            ))}
          </div>
          {rule === "optional" ? (
            <div className="flex items-center gap-2 pt-1">
              <span className="flex-1 text-sm text-ink-2">كم إضافة بالكثير؟</span>
              {[1, 2, 3, 5, 10].map((n) => <Choice key={n} on={max === n} className="min-w-12 px-2" aria-label={`لين ${n}`} onClick={() => setMax(n)}><span className="num">{n}</span></Choice>)}
            </div>
          ) : null}
        </fieldset>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-base font-semibold">الاختيارات</legend>
          {options.map((o, k) => (
            <div key={o.key} className="grid grid-cols-2 gap-2 rounded-2xl bg-muted p-2">
              <div className="col-span-2 flex items-center gap-1">
              <Input value={o.name} onChange={(e) => set(o.key, { name: e.target.value })} maxLength={40} placeholder="الاسم" aria-label={`اسم الاختيار ${k + 1}`} className="min-w-0 flex-1 bg-card font-semibold" />
              <span className="flex shrink-0">
                <Button type="button" size="icon" variant="ghost" aria-label={`ارفع ${o.name || k + 1}`} disabled={k === 0} onClick={() => setOptions((os) => { const n = [...os]; [n[k - 1], n[k]] = [n[k], n[k - 1]]; return n; })}><ArrowUp /></Button>
                <Button type="button" size="icon" variant="ghost" aria-label={`شيل ${o.name || k + 1}`} disabled={options.length === 1} onClick={() => setOptions((os) => os.filter((x) => x.key !== o.key))}><Trash2 className="text-bad" /></Button>
              </span>
              </div>
              <label className="flex items-center gap-2 text-sm text-ink-2"><span className="flex-1 ps-2">يزيد السعر</span><Input dir="ltr" inputMode="decimal" value={o.price} onChange={(e) => set(o.key, { price: normalizeNumber(e.target.value) })} placeholder="0" aria-label={`زيادة سعر ${o.name || k + 1}`} className="num w-20 bg-card px-1 text-center font-bold" /></label>
              <label className="flex items-center gap-2 text-sm text-ink-2"><span className="flex-1 ps-2">يكلّفك</span><Input dir="ltr" inputMode="decimal" value={o.cost} onChange={(e) => set(o.key, { cost: normalizeNumber(e.target.value) })} placeholder="0" aria-label={`تكلفة ${o.name || k + 1}`} className="num w-20 bg-card px-1 text-center" /></label>
            </div>
          ))}
          {options.length < 30 ? <Button type="button" variant="ghost" className="justify-self-start text-sky-700" onClick={() => setOptions((os) => [...os, { ...row(), key: crypto.randomUUID() }])}><Plus /> اختيار</Button> : null}
          {rule === "quiet" ? <p className="text-sm text-ink-3">«{filled[0]?.name ?? "الأول"}» هو العادي: يتحدد لحاله، وما ينكتب للمطبخ إلا لو تغيّر.</p> : null}
        </fieldset>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-base font-semibold">على أي منتجات؟</legend>
          <div className="flex flex-wrap gap-2" role="group">
            {products.length > 1 ? <Choice role="checkbox" on={on.length === products.length} onClick={() => setOn(on.length === products.length ? [] : products.map((p) => p.id))}>كلها</Choice> : null}
            {products.map((p) => <Choice key={p.id} role="checkbox" on={on.includes(p.id)} onClick={() => setOn(on.includes(p.id) ? on.filter((x) => x !== p.id) : [...on, p.id])}>{p.name}</Choice>)}
          </div>
        </fieldset>
        {error ? <Notice tone="bad" icon={CircleAlert} role="alert">{error}</Notice> : null}
      </form>
    </Sheet>
  );
}
