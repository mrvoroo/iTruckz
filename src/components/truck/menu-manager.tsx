"use client";

import { useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, ChevronUp, LoaderCircle, PackageCheck, PackageX, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { normalizeNumber } from "@/lib/validation";
import { Badge, Choice, listCard } from "@/components/kit";
import { setSoldOut } from "@/app/t/[slug]/order-actions";
import { ReadyMenu, SamplePrices } from "./ready-menu";
import { OptionGroups, type Group } from "./option-groups";
import { deleteCategory, deleteProduct, moveCategory, saveCategory, saveProduct, setProductActive } from "@/app/t/[slug]/manage-actions";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

export type Category = { id: string; name: string };
export type Product = { id: string; name: string; price: number; cost: number; categoryId: string | null; active: boolean; soldOut: boolean; sample: boolean; groupIds: string[] };

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

// إدارة المنيو: كل تصنيف قائمة، تدوس على المنتج يفتح تعديله تحته. الإيقاف بزرار واحد.
export function MenuManager({ slug, businessType, categories, products, groups }: { slug: string; businessType: string; categories: Category[]; products: Product[]; groups: Group[] }) {
  const [editing, setEditing] = useState<string | null>(null); // id المنتج، أو "new:<categoryId>"
  const sections = [
    ...categories.map((c, i) => ({ cat: c, first: i === 0, last: i === categories.length - 1 })),
    ...(products.some((p) => !p.categoryId) ? [{ cat: null, first: false, last: false }] : []),
  ];

  return (
    <div className="grid grid-cols-1 items-start gap-6 pb-28 lg:grid-cols-2">
      {products.length === 0 ? <ReadyMenu slug={slug} businessType={businessType} /> : <SamplePrices slug={slug} count={products.filter((p) => p.sample).length} />}
      {sections.map(({ cat, first, last }) => {
        const items = products.filter((p) => p.categoryId === (cat?.id ?? null));
        return (
          <section key={cat?.id ?? "none"} className="grid grid-cols-1 gap-2">
            {cat ? (
              <CategoryHeader slug={slug} cat={cat} first={first} last={last} empty={items.length === 0} />
            ) : (
              <h2 className="px-1 font-display text-lg font-bold text-ink-3">بدون تصنيف</h2>
            )}
            <ul className={cn(listCard, "grid-cols-1")}>
              {items.map((p) => (
                <li key={p.id}>
                  <ProductRow slug={slug} p={p} groups={groups} open={editing === p.id} onToggle={() => setEditing(editing === p.id ? null : p.id)} />
                  <AnimatePresence initial={false}>
                    {editing === p.id ? (
                      <Expand key="e">
                        <ProductForm slug={slug} categories={categories} groups={groups} initial={p} onDone={() => setEditing(null)} />
                      </Expand>
                    ) : null}
                  </AnimatePresence>
                </li>
              ))}
              {cat ? (
                <li>
                  <AnimatePresence initial={false}>
                    {editing === `new:${cat.id}` ? (
                      <Expand key="n">
                        <ProductForm slug={slug} categories={categories} groups={groups} initial={{ categoryId: cat.id }} onDone={() => setEditing(null)} />
                      </Expand>
                    ) : (
                      <button type="button" onClick={() => setEditing(`new:${cat.id}`)} className="flex min-h-14 w-full items-center gap-2 px-4 font-semibold text-sky-700 transition-colors hover:bg-sky-50">
                        <Plus className="size-5" /> منتج في «{cat.name}»
                      </button>
                    )}
                  </AnimatePresence>
                </li>
              ) : null}
            </ul>
          </section>
        );
      })}

      <div className="lg:col-span-2"><NewCategory slug={slug} /></div>
      <div className="lg:col-span-2"><OptionGroups slug={slug} groups={groups} products={products.map((p) => ({ id: p.id, name: p.name }))} /></div>
    </div>
  );
}

function Expand({ children }: { children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
      <div>{children}</div>
    </motion.div>
  );
}

function ProductRow({ slug, p, groups, open, onToggle }: { slug: string; p: Product; groups: Group[]; open: boolean; onToggle: () => void }) {
  const [active, setActive] = useState(p.active);
  const [pending, start] = useTransition();
  return (
    <div className={cn("flex items-center gap-3 p-3 ps-4 transition-colors", open ? "bg-sky-50" : "hover:bg-sky-50/50", !active && "bg-muted")}>
      <button type="button" onClick={onToggle} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-start" aria-expanded={open}>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2"><span className={cn("truncate font-semibold", !active && "text-ink-3 line-through")}>{p.name}</span>{p.soldOut ? <Badge tone="bad" className="shrink-0 px-2 py-0.5">خلص اليوم</Badge> : null}{p.sample ? <Badge tone="warn" className="shrink-0 px-2 py-0.5">سعر مثال</Badge> : null}</span>
          <span className="block truncate text-sm text-ink-3">{groups.filter((g) => p.groupIds.includes(g.id!)).map((g) => `${g.name} · `).join("")}ربح <span className="num">{fmt(Math.max(0, p.price - p.cost))}</span></span>
        </span>
        <span className="shrink-0 font-display text-xl font-bold text-ink"><span className="num">{fmt(p.price)}</span> <small className="text-xs font-normal text-ink-3">ر.س</small></span>
      </button>
      <Switch
        size="lg"
        checked={active}
        disabled={pending}
        aria-label={active ? `أوقف ${p.name}` : `شغّل ${p.name}`}
        onCheckedChange={(v) => {
          setActive(v);
          start(async () => {
            const r = await safely(setProductActive(slug, p.id, v));
            if (r.error) setActive(!v);
          });
        }}
      />
    </div>
  );
}

function ProductForm({ slug, categories, groups, initial, onDone }: { slug: string; categories: Category[]; groups: Group[]; initial: Partial<Product>; onDone: () => void }) {
  const [name, setName] = useState(initial.name ?? "");
  const [price, setPrice] = useState(initial.price != null ? fmt(initial.price) : "");
  const [cost, setCost] = useState(initial.cost != null ? fmt(initial.cost) : "");
  const [categoryId, setCategoryId] = useState<string | null>(initial.categoryId ?? null);
  const [groupIds, setGroupIds] = useState<string[]>(initial.groupIds ?? []);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const profit = Number(price || 0) - Number(cost || 0);

  const run = (fn: () => Promise<{ error?: string }>, close = true) =>
    start(async () => {
      setError(null);
      const r = await safely(fn());
      if (r.error) setError(r.error);
      else if (close) onDone();
    });

  return (
    <form
      className="grid grid-cols-1 gap-4 bg-sky-50 p-4 pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveProduct(slug, { id: initial.id ?? null, name, price, cost: cost || "0", categoryId, groupIds, active: initial.active ?? true }));
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor="p-name" className="text-base">اسم المنتج</Label>
        <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus={!initial.id} placeholder="مثلاً: كرك زعفران" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="p-price" className="text-base">السعر</Label>
          <div className="relative">
            <Input id="p-price" dir="ltr" inputMode="decimal" value={price} onChange={(e) => setPrice(normalizeNumber(e.target.value))} className="pe-12 text-center font-display text-xl font-bold" placeholder="0" />
            <span className="pointer-events-none absolute inset-y-0 end-3 grid place-items-center text-sm text-ink-3">ر.س</span>
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="p-cost" className="text-base">التكلفة</Label>
          <div className="relative">
            <Input id="p-cost" dir="ltr" inputMode="decimal" value={cost} onChange={(e) => setCost(normalizeNumber(e.target.value))} className="pe-12 text-center text-lg" placeholder="0" />
            <span className="pointer-events-none absolute inset-y-0 end-3 grid place-items-center text-sm text-ink-3">ر.س</span>
          </div>
        </div>
      </div>
      <p className={cn("-mt-2 text-sm", profit < 0 ? "font-semibold text-bad" : "text-ink-3")}>
        ربحك في الواحد: <b className="num">{fmt(Math.round(profit * 100) / 100)}</b> ر.س {profit < 0 ? "· التكلفة أكبر من السعر!" : ""}
      </p>

      {categories.length ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-base font-semibold">التصنيف</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup">
            {categories.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={categoryId === c.id} onClick={() => setCategoryId(c.id)}
                className={cn("min-h-12 rounded-full border-2 px-4 py-2 text-sm font-semibold", categoryId === c.id ? "border-sky-700 bg-sky-700 text-white" : "border-line bg-card text-ink-2")}>
                {c.name}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-base font-semibold">الأحجام والإضافات</legend>
        {groups.length ? (
          <div className="flex flex-wrap gap-2" role="group">
            {groups.map((g) => (
              <Choice key={g.id} role="checkbox" on={groupIds.includes(g.id!)} onClick={() => setGroupIds(groupIds.includes(g.id!) ? groupIds.filter((x) => x !== g.id) : [...groupIds, g.id!])}>{g.name}</Choice>
            ))}
          </div>
        ) : <p className="text-sm text-ink-3">سوّ مجموعة من «الأحجام والإضافات» آخر الصفحة، وتطلع لك هنا.</p>}
      </fieldset>

      {initial.id ? (
        <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => setSoldOut(slug, initial.id!, !initial.soldOut))}>
          {initial.soldOut ? <PackageCheck /> : <PackageX />} {initial.soldOut ? "رجع موجود" : "خلص اليوم"}
        </Button>
      ) : null}

      {error ? <ErrorNote text={error} /> : null}
      <div className="flex gap-2">
        <Button type="submit" size="lg" className="flex-1" disabled={pending || !name.trim() || price === ""}>
          {pending ? <LoaderCircle className="animate-spin" /> : null} حفظ
        </Button>
        <Button type="button" size="lg" variant="outline" onClick={onDone}>إلغاء</Button>
        {initial.id ? (
          <Button type="button" size="icon" variant="ghost" aria-label="احذف المنتج" disabled={pending}
            onClick={() => { if (confirm(`تحذف «${initial.name}»؟`)) run(() => deleteProduct(slug, initial.id!)); }}>
            <Trash2 className="text-bad" />
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function CategoryHeader({ slug, cat, first, last, empty }: { slug: string; cat: Category; first: boolean; last: boolean; empty: boolean }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(cat.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => { setError(null); const r = await safely(fn()); if (r.error) setError(r.error); else setRenaming(false); });

  if (renaming) {
    return (
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => saveCategory(slug, cat.id, name)); }}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus aria-label="اسم التصنيف" />
        <Button type="submit" disabled={pending || !name.trim()}>حفظ</Button>
        <Button type="button" size="icon" variant="ghost" aria-label="إلغاء" onClick={() => { setRenaming(false); setName(cat.name); }}><X /></Button>
      </form>
    );
  }
  return (
    <div className="flex items-center gap-1 px-1">
      <h2 className="flex-1 truncate font-display text-lg font-bold">{cat.name}</h2>
      {pending ? <LoaderCircle className="size-5 animate-spin text-ink-3" /> : null}
      <Button size="icon" variant="ghost" aria-label="غيّر اسم التصنيف" onClick={() => setRenaming(true)}><Pencil className="size-4.5" /></Button>
      <Button size="icon" variant="ghost" aria-label="لفوق" disabled={first || pending} onClick={() => run(() => moveCategory(slug, cat.id, -1))}><ChevronUp /></Button>
      <Button size="icon" variant="ghost" aria-label="لتحت" disabled={last || pending} onClick={() => run(() => moveCategory(slug, cat.id, 1))}><ChevronDown /></Button>
      {empty ? (
        <Button size="icon" variant="ghost" aria-label="احذف التصنيف" disabled={pending} onClick={() => run(() => deleteCategory(slug, cat.id))}><Trash2 className="size-4.5 text-bad" /></Button>
      ) : null}
      {error ? <ErrorNote text={error} /> : null}
    </div>
  );
}

function NewCategory({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <Button variant="secondary" size="lg" className="w-full lg:w-auto" onClick={() => setOpen(true)}>
        <Plus /> تصنيف جديد
      </Button>
    );
  }
  return (
    <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await safely(saveCategory(slug, null, name)); if (r.error) setError(r.error); else { setOpen(false); setName(""); } }); }}>
      <div className="flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus placeholder="مثلاً: مشروبات باردة" aria-label="اسم التصنيف" />
        <Button type="submit" disabled={pending || !name.trim()}>{pending ? <LoaderCircle className="animate-spin" /> : null} أضف</Button>
        <Button type="button" size="icon" variant="ghost" aria-label="إلغاء" onClick={() => setOpen(false)}><X /></Button>
      </div>
      {error ? <ErrorNote text={error} /> : null}
    </form>
  );
}
