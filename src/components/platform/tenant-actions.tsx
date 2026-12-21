"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Pause, Play, TimerReset, Zap, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { activateSubscription, extendTrial, setTenantSuspended } from "@/app/platform/actions";
import { normalizeNumber } from "@/lib/validation";
import { PLAN, PLAN_PRICE as PRICE, type Plan } from "./shared";

const METHOD: Record<string, string> = { transfer: "تحويل", stc_pay: "STC Pay", cash: "كاش", other: "غيره" };
type T = { id: string; name: string; status: string; plan: Plan; extra_trucks: number };

/** أزرار الترك في لوحة المطوّر: تفعيل/تجديد، مدّ التجربة، إيقاف/رجوع */
export function TenantActions({ t }: { t: T }) {
  const [panel, setPanel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => { setError(null); const r = await fn(); if (r.error) setError(r.error); });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Button className="h-11" onClick={() => setPanel((v) => !v)}><Zap className="size-4" /> {t.status === "active" ? "جدّد الاشتراك" : "فعّل اشتراك"}</Button>
        {t.status === "trial" ? (
          <Button variant="outline" className="h-11" disabled={pending} onClick={() => run(() => extendTrial(t.id, 7))}><TimerReset className="size-4" /> مدّ التجربة 7 أيام</Button>
        ) : null}
        {t.status === "suspended" ? (
          <Button variant="outline" className="h-11" disabled={pending} onClick={() => run(() => setTenantSuspended(t.id, false))}><Play className="size-4" /> رجّعه</Button>
        ) : (
          <Button variant="ghost" className="h-11 text-bad" disabled={pending}
            onClick={() => { if (window.confirm(`توقف «${t.name}»؟ البيع هيقف عندهم.`)) run(() => setTenantSuspended(t.id, true)); }}>
            <Pause className="size-4" /> وقّف
          </Button>
        )}
        {pending ? <LoaderCircle className="size-5 animate-spin self-center text-ink-3" /> : null}
      </div>
      {panel ? <ActivateForm t={t} onDone={() => setPanel(false)} /> : null}
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
    </div>
  );
}

function ActivateForm({ t, onDone }: { t: T; onDone: () => void }) {
  const [plan, setPlan] = useState<Plan>(t.status === "trial" ? "basic" : t.plan);
  const [months, setMonths] = useState<1 | 3 | 6 | 12>(1);
  const [extra, setExtra] = useState(t.extra_trucks);
  const [method, setMethod] = useState<"transfer" | "stc_pay" | "cash" | "other">("transfer");
  const [reference, setReference] = useState("");
  const suggested = PRICE(plan, plan === "fleet" ? extra : 0) * months;
  const [amount, setAmount] = useState<string | null>(null); // null = المقترح
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const value = amount ?? String(suggested);

  const chip = (on: boolean) => cn("h-10 rounded-xl border-2 px-3 text-sm font-semibold", on ? "border-sky-600 bg-sky-50 text-sky-800" : "border-line bg-card text-ink-2");

  return (
    <form className="grid gap-3 rounded-xl border-2 border-sky-200 bg-sky-50/50 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = await activateSubscription({ tenantId: t.id, plan, months, amount: value, method, reference: reference || undefined, extraTrucks: extra });
          if (r.error) setError(r.error); else onDone();
        });
      }}>
      <div className="flex items-center justify-between">
        <p className="font-semibold">تفعيل «{t.name}»</p>
        <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="إلغاء" onClick={onDone}><X className="size-4" /></Button>
      </div>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="الباقة">
        {(Object.keys(PLAN) as Plan[]).map((p) => <button key={p} type="button" role="radio" aria-checked={plan === p} className={chip(plan === p)} onClick={() => { setPlan(p); setAmount(null); }}>{PLAN[p]}</button>)}
      </div>
      {plan === "fleet" ? (
        <label className="flex items-center gap-2 text-sm">
          <span className="flex-1">عربات زيادة فوق الـ 3 (129 ر.س لكل عربة)</span>
          <Input type="number" min={0} max={50} value={extra} onChange={(e) => { setExtra(Math.max(0, Math.min(50, Number(e.target.value) || 0))); setAmount(null); }} className="num h-10 w-20 text-center" />
        </label>
      ) : null}
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="المدة">
        {([1, 3, 6, 12] as const).map((m) => <button key={m} type="button" role="radio" aria-checked={months === m} className={chip(months === m)} onClick={() => { setMonths(m); setAmount(null); }}>{m === 12 ? "سنة" : `${m} ${m === 1 ? "شهر" : "شهور"}`}</button>)}
      </div>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="طريقة الدفع">
        {(Object.keys(METHOD) as (keyof typeof METHOD)[]).map((k) => <button key={k} type="button" role="radio" aria-checked={method === k} className={chip(method === k)} onClick={() => setMethod(k as typeof method)}>{METHOD[k]}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-sm">المبلغ (ر.س)
          <Input inputMode="decimal" dir="ltr" value={value} onChange={(e) => setAmount(normalizeNumber(e.target.value))} className="num h-11 text-center font-bold" />
        </label>
        <label className="grid gap-1 text-sm">رقم العملية (اختياري)
          <Input dir="ltr" value={reference} onChange={(e) => setReference(e.target.value.slice(0, 80))} className="h-11" />
        </label>
      </div>
      <Button type="submit" size="lg" disabled={pending || value === ""}>{pending ? <LoaderCircle className="animate-spin" /> : <Zap />} فعّل</Button>
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
    </form>
  );
}
