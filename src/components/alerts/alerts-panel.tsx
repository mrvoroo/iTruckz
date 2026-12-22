"use client";

import { useState, useTransition } from "react";
import { Check, CheckCheck, CircleCheck, LoaderCircle, ShieldAlert, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { closeRejected, saveAlertRules, seeAlerts } from "@/app/t/[slug]/accounts-actions";
import { normalizeNumber } from "@/lib/validation";
import { money, riyadhTime } from "@/components/orders/labels";

export type AlertItem = { id: string; severity: "bad" | "warn"; text: string; who: string | null; truck: string | null; at: string; seen: boolean; resolved: boolean };
export type RejectedItem = { id: string; items: string; total: number | null; reason: string; who: string; at: string; car: string; payment: string };
export type Rules = { blind_count: boolean; shortage_limit: number; expense_limit: number; cancel_pct: number; cancel_min: number; discount_limit: number; discount_pct: number; unpaid_minutes: number; open_hours: number };

export function AlertsPanel({ slug, owner, alerts, rejected, rules }: { slug: string; owner: boolean; alerts: AlertItem[]; rejected: RejectedItem[]; rules: Rules }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fresh = alerts.filter((a) => !a.seen && !a.resolved);
  const old = alerts.filter((a) => a.seen || a.resolved);
  const see = (id: string | null) => start(async () => { const r = await seeAlerts(slug, id); setError(r.error ?? null); });

  return (
    <div className="grid gap-6">
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}

      {rejected.length ? (
        <section className="grid gap-2">
          <h2 className="font-display text-lg font-bold">طلبات ما انقبلت</h2>
          <p className="text-sm text-ink-3">الموظف باعها والجهاز ما قدر يرفعها. سجّلها طلب جديد لو الفلوس انقبضت، وبعدها اقفلها هنا.</p>
          <ul className="grid gap-2">{rejected.map((r) => <Rejected key={r.id} slug={slug} r={r} />)}</ul>
        </section>
      ) : null}

      <section className="grid gap-2">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">الجديد</h2>
          {owner && fresh.length > 1 ? <Button variant="ghost" disabled={pending} onClick={() => see(null)}><CheckCheck /> شفتها كلها</Button> : null}
        </div>
        {fresh.length ? (
          <ul className="grid gap-2">
            {fresh.map((a) => (
              <Row key={a.id} a={a} action={owner ? <Button size="icon" variant="ghost" aria-label="شفته" disabled={pending} onClick={() => see(a.id)}><Check /></Button> : null} />
            ))}
          </ul>
        ) : (
          <p className="flex items-center justify-center gap-2 rounded-2xl bg-good-bg p-5 font-semibold text-good"><CircleCheck className="size-5" /> كل شي تمام، ما فيه تنبيهات</p>
        )}
        {!owner && fresh.length ? <p className="text-xs text-ink-3">المالك بس يعلّم إنه شاف التنبيه.</p> : null}
      </section>

      {old.length ? (
        <details className="grid gap-2">
          <summary className="flex min-h-11 cursor-pointer items-center font-display text-lg font-bold">القديم ({old.length})</summary>
          <ul className="grid gap-2 opacity-75">{old.map((a) => <Row key={a.id} a={a} />)}</ul>
        </details>
      ) : null}

      <RulesForm slug={slug} rules={rules} />
    </div>
  );
}

function Row({ a, action }: { a: AlertItem; action?: React.ReactNode }) {
  const Icon = a.severity === "bad" ? ShieldAlert : TriangleAlert;
  return (
    <li className="flex items-start gap-3 rounded-2xl border border-line bg-card p-3.5">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", a.severity === "bad" ? "bg-bad-bg text-bad" : "bg-amber-100 text-amber-900")}><Icon className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-relaxed">{a.text}</p>
        <p className="text-xs text-ink-3">{[a.who, a.truck, riyadhTime(a.at), a.resolved ? "انحل لحاله" : null].filter(Boolean).join(" · ")}</p>
      </div>
      {action}
    </li>
  );
}

function Rejected({ slug, r }: { slug: string; r: RejectedItem }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <li className="grid gap-2 rounded-2xl border-2 border-bad/30 bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">{r.items || "طلب"}</p>
        {r.total !== null ? <span className="num shrink-0 font-display text-lg font-bold">{money(r.total)} <small className="text-xs font-normal text-ink-3">ر.س</small></span> : null}
      </div>
      <p className="text-xs text-ink-3">{[r.who, r.payment, r.car, riyadhTime(r.at)].filter(Boolean).join(" · ")}</p>
      <p className="text-sm font-semibold text-bad">{r.reason}</p>
      {open ? (
        <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const x = await closeRejected(slug, r.id, note); setError(x.error ?? null); }); }}>
          <Input autoFocus value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder="إيش سويت فيه؟" aria-label="إيش سويت فيه؟" />
          <Button type="submit" disabled={pending || !note.trim()}>{pending ? <LoaderCircle className="animate-spin" /> : null} اقفله</Button>
        </form>
      ) : <Button variant="secondary" onClick={() => setOpen(true)}>راجعته</Button>}
      {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
    </li>
  );
}

const FIELDS: { key: Exclude<keyof Rules, "blind_count">; label: string; unit: string }[] = [
  { key: "shortage_limit", label: "نبّهني لو العجز أو الزيادة أكثر من", unit: "ر.س" },
  { key: "expense_limit", label: "مصاريف المندوب من الدرج في الوردية أكثر من", unit: "ر.س" },
  { key: "cancel_pct", label: "نبّهني لو إلغاءات الموظف أكثر من", unit: "%" },
  { key: "cancel_min", label: "وعلى الأقل", unit: "إلغاءات" },
  { key: "discount_limit", label: "أقصى خصم للمندوب بدون رمز المدير", unit: "%" },
  { key: "discount_pct", label: "نبّهني لو خصومات الموظف أكثر من", unit: "% من بيعه" },
  { key: "unpaid_minutes", label: "طلب جاهز وما اندفع بعد", unit: "دقيقة" },
  { key: "open_hours", label: "وردية مفتوحة أكثر من", unit: "ساعة" },
];

function RulesForm({ slug, rules }: { slug: string; rules: Rules }) {
  const [blind, setBlind] = useState(rules.blind_count);
  const [v, setV] = useState(() => Object.fromEntries(FIELDS.map((f) => [f.key, String(rules[f.key])])));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <details className="rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]">
      <summary className="flex min-h-11 cursor-pointer items-center font-display text-lg font-bold">متى يوصلك تنبيه؟</summary>
      <form className="mt-3 grid gap-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveAlertRules(slug, { blind_count: blind, ...v }); setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: "انحفظ" }); }); }}>
        <div className="flex items-center gap-3">
          <Label htmlFor="blind" className="flex-1 leading-relaxed">المندوب يعدّ الدرج من غير ما يشوف الكاش المفروض (الأفضل)</Label>
          <Switch id="blind" checked={blind} onCheckedChange={setBlind} />
        </div>
        {FIELDS.map((f) => (
          <div key={f.key} className="flex items-center gap-3">
            <Label htmlFor={f.key} className="flex-1 leading-relaxed">{f.label}</Label>
            <Input id={f.key} inputMode="decimal" dir="ltr" value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: normalizeNumber(e.target.value) })} className="num w-20 text-center font-bold" />
            <span className="w-14 text-sm text-ink-3">{f.unit}</span>
          </div>
        ))}
        <Button type="submit" size="lg" disabled={pending || FIELDS.some((f) => v[f.key] === "")}>{pending ? <LoaderCircle className="animate-spin" /> : null} احفظ</Button>
        {msg ? <p role={msg.ok ? "status" : "alert"} className={cn("text-sm font-semibold", msg.ok ? "text-good" : "text-bad")}>{msg.text}</p> : null}
      </form>
    </details>
  );
}
