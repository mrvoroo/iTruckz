"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Pencil, Plus, Power, Truck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { addTruck, renameTruck, setTruckActive } from "@/app/t/[slug]/manage-actions";

export type TruckRow = { id: string; name: string; active: boolean; staff: number };

export function TrucksManager({ slug, trucks, limit }: { slug: string; trucks: TruckRow[]; limit: number }) {
  const activeCount = trucks.filter((t) => t.active).length;
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState(`العربة ${trucks.length + 1}`);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const full = activeCount >= limit;

  return (
    <div className="grid gap-4">
      <p className="rounded-2xl bg-sky-50 px-4 py-3 text-sm text-ink-2">
        شغّال <b className="num">{activeCount}</b> من <b className="num">{limit}</b> عربات في باقتك.
      </p>
      <ul className="grid gap-3">
        {trucks.map((t) => <TruckItem key={t.id} slug={slug} t={t} />)}
      </ul>
      {adding ? (
        <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { setError(null); const r = await addTruck(slug, name); if (r.error) setError(r.error); else setAdding(false); }); }}>
          <div className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus aria-label="اسم العربة" />
            <Button type="submit" disabled={pending || !name.trim()}>{pending ? <LoaderCircle className="animate-spin" /> : null} أضف</Button>
            <Button type="button" size="icon" variant="ghost" aria-label="إلغاء" onClick={() => setAdding(false)}><X /></Button>
          </div>
        </form>
      ) : (
        <Button size="xl" disabled={full} onClick={() => setAdding(true)}>
          <Plus /> أضف عربة
        </Button>
      )}
      {full && !adding ? <p className="text-center text-sm text-ink-3">عايز عربات أكتر؟ باقة الأسطول لحد 3 عربات، والزيادة 129 ر.س للعربة.</p> : null}
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
    </div>
  );
}

function TruckItem({ slug, t }: { slug: string; t: TruckRow }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(t.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => { setError(null); const r = await fn(); if (r.error) setError(r.error); else setRenaming(false); });

  return (
    <li className={cn("rounded-2xl border border-line bg-card p-4", !t.active && "bg-muted")}>
      {renaming ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => renameTruck(slug, t.id, name)); }}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus aria-label="اسم العربة" />
          <Button type="submit" disabled={pending || !name.trim()}>حفظ</Button>
          <Button type="button" size="icon" variant="ghost" aria-label="إلغاء" onClick={() => { setRenaming(false); setName(t.name); }}><X /></Button>
        </form>
      ) : (
        <div className="flex items-center gap-3">
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", t.active ? "bg-sky-50 text-sky-700" : "bg-card text-ink-3")}><Truck className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className={cn("truncate font-semibold", !t.active && "text-ink-3")}>{t.name}</p>
            <p className="text-sm text-ink-3">{t.active ? (t.staff ? `${t.staff} موظف` : "مفيش موظفين لسه") : "موقوفة"}</p>
          </div>
          <Button size="icon" variant="ghost" aria-label="غيّر الاسم" onClick={() => setRenaming(true)}><Pencil className="size-4.5" /></Button>
          <Button size="icon" variant="ghost" aria-label={t.active ? "أوقف العربة" : "شغّل العربة"} disabled={pending} onClick={() => run(() => setTruckActive(slug, t.id, !t.active))}>
            {pending ? <LoaderCircle className="animate-spin" /> : <Power className={t.active ? "text-bad" : "text-good"} />}
          </Button>
        </div>
      )}
      {error ? <p role="alert" className="mt-2 text-sm font-semibold text-bad">{error}</p> : null}
    </li>
  );
}
