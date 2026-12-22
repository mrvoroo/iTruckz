"use client";

import { useState, useTransition } from "react";
import { motion } from "motion/react";
import { PackageX, Plus, UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Choice, EmptyState } from "@/components/kit";
import { setSoldOut } from "@/app/t/[slug]/order-actions";
import { sar, toHalalas } from "@/lib/halalas";
import type { MenuCategory, MenuProduct } from "@/lib/menu";
import { ErrorNote } from "@/components/error-note";

/** المنيو كأزرار: التصنيفات فوق، ودوسة على المنتج تضيفه */
export function ProductGrid({ slug, categories, products, count, onPick }: {
  /** null = تدريب: من غير زر «خلص صنف» لأنه يوقف البيع الحقيقي */
  slug: string | null; categories: MenuCategory[]; products: MenuProduct[]; count: (id: string) => number; onPick: (p: MenuProduct) => void;
}) {
  const tabs = [...categories, ...(products.some((p) => !p.categoryId) ? [{ id: "none", name: "غيره" }] : [])];
  const [chosen, setTab] = useState("");
  const [soldOpen, setSoldOpen] = useState(false);
  const tab = tabs.some((t) => t.id === chosen) ? chosen : tabs[0]?.id;
  const shown = tabs.length > 1 ? products.filter((p) => (p.categoryId ?? "none") === tab) : products;

  if (products.length === 0) return <EmptyState icon={UtensilsCrossed} title="المنيو فاضي" text="صاحب العربة يضيف المنتجات من «المنيو»." />;
  return (
    <div className="@container grid grid-cols-1 gap-3">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto py-0.5 pe-4 [scrollbar-width:none] [mask-image:linear-gradient(to_left,#000_calc(100%-1.25rem),transparent)]" role="tablist" aria-label="التصنيفات">
          {tabs.length > 1 ? tabs.map((c) => <Choice key={c.id} role="tab" on={tab === c.id} onClick={() => setTab(c.id)}>{c.name}</Choice>) : null}
        </div>
        {slug ? <Button type="button" variant="ghost" className="shrink-0 px-3 text-sm" onClick={() => setSoldOpen(true)}><PackageX /> خلص صنف</Button> : null}
      </div>
      <div className="grid grid-cols-2 gap-3 @lg:grid-cols-3 @3xl:grid-cols-4">
        {shown.map((p) => {
          const q = count(p.id);
          return (
            <motion.button key={p.id} type="button" whileTap={{ scale: 0.96 }} disabled={p.soldOut} onClick={() => onPick(p)}
              className={cn("relative flex min-h-24 flex-col justify-between gap-2 rounded-2xl border-2 bg-card p-3 @lg:min-h-28 @lg:p-4 text-start shadow-[var(--shadow-card)] transition-colors disabled:bg-muted disabled:shadow-none",
                q ? "border-sky-600 bg-sky-50" : p.soldOut ? "border-transparent" : "border-line/70 hover:border-sky-300")}>
              <span className={cn("font-semibold leading-snug", p.soldOut && "text-ink-3 line-through")}>{p.name}</span>
              {p.soldOut ? <span className="text-sm font-bold text-bad">خلص اليوم</span> : (
                <span className="flex items-center justify-between gap-2">
                  <span className="font-display text-xl font-bold text-sky-800"><span className="num">{sar(toHalalas(p.price))}</span> <small className="text-xs font-normal text-ink-3">ر.س</small></span>
                  <span aria-hidden className="grid size-8 place-items-center rounded-full bg-sky-100 text-sky-800"><Plus className="size-4.5" strokeWidth={2.5} /></span>
                </span>
              )}
              {q ? (
                <motion.span key={q} initial={{ scale: 0.6 }} animate={{ scale: 1 }} aria-label={`${q} في السلة`}
                  className="num absolute -top-2 -left-2 grid size-8 place-items-center rounded-full bg-sky-700 font-bold text-white shadow">{q}</motion.span>
              ) : null}
            </motion.button>
          );
        })}
      </div>
      {slug && soldOpen ? <SoldOutSheet slug={slug} products={products} onClose={() => setSoldOpen(false)} /> : null}
    </div>
  );
}

/** «خلص اليوم» بدوسة. يرجع لحاله مع بداية يوم جديد */
export function SoldOutSheet({ slug, products, onClose }: { slug: string; products: { id: string; name: string; soldOut: boolean }[]; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet title="إيش خلص اليوم؟" onClose={onClose}>
      <p className="-mt-2 text-sm text-ink-3">اللي تقفله ما ينباع من أي جهاز، ويرجع لحاله بكرة.</p>
      {error ? <ErrorNote text={error} /> : null}
      <ul className="grid divide-y divide-line">
        {products.map((p) => <SoldOutRow key={p.id} slug={slug} p={p} onError={setError} />)}
      </ul>
    </Sheet>
  );
}

function SoldOutRow({ slug, p, onError }: { slug: string; p: { id: string; name: string; soldOut: boolean }; onError: (e: string | null) => void }) {
  const [local, setLocal] = useState<boolean | null>(null); // لحد ما السيرفر يرد
  const [pending, start] = useTransition();
  const out = local ?? p.soldOut;
  return (
    <li>
      <label className="flex min-h-14 cursor-pointer items-center gap-3 text-lg font-semibold">
        <span className={cn("min-w-0 flex-1", out && "text-ink-3 line-through")}>{p.name}</span>
        <span className={cn("text-sm font-bold", out ? "text-bad" : "text-good")}>{out ? "خلص" : "موجود"}</span>
        <Switch size="lg" checked={!out} disabled={pending} aria-label={`${p.name} موجود`}
          onCheckedChange={(v) => {
            setLocal(!v);
            start(async () => {
              const r = await setSoldOut(slug, p.id, !v).catch(() => ({ error: "ما فيه نت. قول للكل بنفسك، وعلّمه لما يرجع" }));
              onError(r.error ?? null);
              setLocal(null);
            });
          }} />
      </label>
    </li>
  );
}
