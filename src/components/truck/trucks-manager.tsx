"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Pencil, Plus, Power, Truck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { IconTile } from "@/components/kit";
import { addTruck, renameTruck, setTruckActive } from "@/app/t/[slug]/manage-actions";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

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
      <div className="flex items-center gap-3 rounded-2xl bg-sky-100 px-4 py-3 text-sm font-semibold text-sky-900">
        <span className="flex gap-1" aria-hidden>
          {Array.from({ length: Math.min(limit, 8) }, (_, i) => <span key={i} className={cn("h-2.5 w-6 rounded-full", i < activeCount ? "bg-sky-700" : "bg-sky-200")} />)}
        </span>
        <span><span className="num">{activeCount}</span> شغّالة من <span className="num">{limit}</span> في باقتك</span>
      </div>
      <ul className="grid gap-3">
        {trucks.map((t) => <TruckItem key={t.id} slug={slug} t={t} />)}
      </ul>
      {adding ? (
        <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { setError(null); const r = await safely(addTruck(slug, name)); if (r.error) setError(r.error); else setAdding(false); }); }}>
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
      {full && !adding ? <p className="text-center text-sm text-ink-3">تبغى عربات أكثر؟ باقة الأسطول حتى 3 عربات، والزيادة 129 ر.س للعربة.</p> : null}
      {error ? <ErrorNote text={error} /> : null}
    </div>
  );
}

function TruckItem({ slug, t }: { slug: string; t: TruckRow }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(t.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => { setError(null); const r = await safely(fn()); if (r.error) setError(r.error); else setRenaming(false); });

  return (
    <li className={cn("rounded-[var(--radius-card)] bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-line/70", !t.active && "bg-muted shadow-none")}>
      {renaming ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => renameTruck(slug, t.id, name)); }}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus aria-label="اسم العربة" />
          <Button type="submit" disabled={pending || !name.trim()}>حفظ</Button>
          <Button type="button" size="icon" variant="ghost" aria-label="إلغاء" onClick={() => { setRenaming(false); setName(t.name); }}><X /></Button>
        </form>
      ) : (
        <div className="flex items-center gap-3">
          <IconTile icon={Truck} tone={t.active ? "info" : "muted"} />
          <div className="min-w-0 flex-1">
            <p className={cn("truncate font-semibold", !t.active && "text-ink-3")}>{t.name}</p>
            <p className="text-sm text-ink-3">{t.active ? (t.staff ? `${t.staff} موظف` : "ما فيه موظفين للحين") : "موقوفة"}</p>
          </div>
          <Button size="icon" variant="ghost" aria-label="غيّر الاسم" onClick={() => setRenaming(true)}><Pencil className="size-4.5" /></Button>
          <Button size="icon" variant="ghost" aria-label={t.active ? "أوقف العربة" : "شغّل العربة"} disabled={pending} onClick={() => run(() => setTruckActive(slug, t.id, !t.active))}>
            {pending ? <LoaderCircle className="animate-spin" /> : <Power className={t.active ? "text-bad" : "text-good"} />}
          </Button>
        </div>
      )}
      {error ? <ErrorNote text={error} className="mt-2" /> : null}
    </li>
  );
}
