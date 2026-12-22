"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, LoaderCircle, PencilLine, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Choice, listCard } from "@/components/kit";
import { ErrorNote } from "@/components/error-note";
import { CAR_BRANDS, POPULAR_CARS, carKey, modelsOf, searchCars } from "@/lib/cars";
import { CAR_COLORS } from "./labels";

const KEY = "itruckz:cars";
const MAX_NAME = 30; // نفس حد الخانة في الداتابيز
/** آخر السيارات على هذا الجهاز أول، وبعدها الأشهر: زبون العربة غالباً يتكرر */
const quick = () => {
  let mine: string[] = [];
  try { mine = (JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown[]).filter((x): x is string => typeof x === "string"); } catch {}
  return [...new Set([...mine, ...POPULAR_CARS])].slice(0, 12);
};
const remember = (name: string) => {
  try { localStorage.setItem(KEY, JSON.stringify([...new Set([name, ...(JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[])])].slice(0, 6))); } catch {}
};

/** السيارة: لون، ونوع من القائمة أو بحث أو كتابة حرة. نفس الورقة قبل الطلب وبعده */
export function CarSheet({ type: type0, color: color0, submitLabel, pending, error, onClose, onDone, children }: {
  type: string; color: string; submitLabel: string; pending?: boolean; error?: string | null; onClose: () => void; onDone: (type: string, color: string) => void; children?: ReactNode;
}) {
  const [type, setType] = useState(type0);
  const [color, setColor] = useState(color0);
  const [q, setQ] = useState("");
  const [brandName, setBrandName] = useState<string | null>(null);
  const [chips] = useState(quick);
  const brand = CAR_BRANDS.find((b) => b.name === brandName);
  const typed = q.trim().replace(/\s+/g, " ").slice(0, MAX_NAME);
  const found = searchCars(typed);
  const pick = (name: string) => { setType(type === name ? "" : name); setQ(""); };

  return (
    <Sheet title="السيارة" onClose={onClose} footer={
      <div className="grid gap-3">
        {error ? <ErrorNote text={error} /> : null}
        <Button size="xl" className="w-full" disabled={pending} onClick={() => { if (type) remember(type); onDone(type, color); }}>
          {pending ? <LoaderCircle className="animate-spin" /> : <Check />} <span className="truncate">{submitLabel}{type || color ? ` · ${[type, color].filter(Boolean).join(" ")}` : ""}</span>
        </Button>
      </div>
    }>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="لون السيارة">
        {CAR_COLORS.map((c) => (
          <button key={c.name} type="button" role="radio" aria-checked={color === c.name} aria-label={c.name} title={c.name} onClick={() => setColor(color === c.name ? "" : c.name)}
            className={cn("grid size-12 place-items-center rounded-full border-2 transition", color === c.name ? "scale-105 border-sky-600 ring-3 ring-sky-200" : "border-line")} style={{ background: c.hex }}>
            {color === c.name ? <Check className={cn("size-5", c.dark ? "text-white" : "text-ink")} /> : null}
          </button>
        ))}
      </div>

      {children}

      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-3" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر، أو اكتب اسم السيارة" aria-label="نوع السيارة" enterKeyHint="done" autoComplete="off" className="h-13 ps-11 text-base"
          onKeyDown={(e) => { if (e.key === "Enter" && typed) { e.preventDefault(); setType(carKey(found[0]?.name ?? "") === carKey(typed) ? found[0].name : typed); setQ(""); } }} />
      </div>

      {typed ? (
        <ul className={cn(listCard, "shadow-none")}>
          {found.map((c) => (
            <li key={c.brand + c.name}>
              <button type="button" onClick={() => pick(c.name)} className="flex min-h-13 w-full items-center justify-between gap-3 px-4 py-2 text-start hover:bg-sky-50">
                <b className="font-semibold">{c.label}</b><span className="text-sm text-ink-3">{c.brand || "كل موديلاتها"}</span>
              </button>
            </li>
          ))}
          {!found.some((c) => carKey(c.name) === carKey(typed)) ? (
            <li>
              <button type="button" onClick={() => { setType(typed); setQ(""); }} className="flex min-h-13 w-full items-center gap-2 px-4 py-2 text-start font-semibold text-sky-700 hover:bg-sky-50">
                <PencilLine aria-hidden className="size-5 shrink-0" /> <span className="min-w-0 break-words">اكتبها «{typed}»</span>
              </button>
            </li>
          ) : null}
        </ul>
      ) : brand ? (
        <div className="grid gap-3">
          <Button type="button" variant="ghost" className="-mx-2 justify-self-start px-2 text-sky-700" onClick={() => setBrandName(null)}><ChevronRight /> كل الماركات</Button>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`موديلات ${brand.name}`}>
            {brand.name === "غيرها" ? null : <Choice on={type === brand.name} onClick={() => pick(brand.name)}>{brand.name} وبس</Choice>}
            {modelsOf(brand).map((m) => <Choice key={m.name} on={type === m.name} onClick={() => pick(m.name)}>{m.label}</Choice>)}
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="سيارات سريعة">
            {(type && !chips.includes(type) ? [type, ...chips] : chips).map((t) => <Choice key={t} on={type === t} onClick={() => pick(t)}>{t}</Choice>)}
          </div>
          <section className="grid gap-2">
            <h3 className="font-display text-lg font-bold">كل الماركات</h3>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CAR_BRANDS.map((b) => (
                <li key={b.name}>
                  <button type="button" onClick={() => { if (b.models.length) setBrandName(b.name); else pick(b.name); }} aria-pressed={b.models.length ? undefined : type === b.name}
                    className={cn("flex min-h-13 w-full items-center justify-between gap-1 rounded-[14px] border-2 px-3 py-1.5 text-start font-semibold leading-tight", type === b.name ? "border-sky-700 bg-sky-50 text-sky-800" : "border-line")}>
                    {b.name}{b.models.length ? <ChevronLeft aria-hidden className="size-4 shrink-0 text-ink-3" /> : null}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </Sheet>
  );
}
