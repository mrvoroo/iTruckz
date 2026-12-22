"use client";

import { useState, useTransition } from "react";
import { ArrowLeft, Check, CheckCheck, ChevronDown, CircleAlert, CircleCheck, LoaderCircle, PackageX, ShieldAlert, SlidersHorizontal, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { closeRejected, saveAlertRules, seeAlerts } from "@/app/t/[slug]/accounts-actions";
import { normalizeNumber } from "@/lib/validation";
import { money, riyadhTime } from "@/components/orders/labels";
import { Awning, Avatar, Badge, Card, IconTile, Notice } from "@/components/kit";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

export type AlertItem = { id: string; severity: "bad" | "warn"; title: string; amount: number | null; todo: string | null; text: string; who: string | null; truck: string | null; at: string; seen: boolean; resolved: boolean };
export type RejectedItem = { id: string; items: string; total: number | null; reason: string; who: string; at: string; car: string; payment: string };
export type Rules = { blind_count: boolean; shortage_limit: number; expense_limit: number; cancel_pct: number; cancel_min: number; discount_limit: number; discount_pct: number; unpaid_minutes: number; open_hours: number; stock_pct: number; stock_units: number; stock_required: boolean };

export function AlertsPanel({ slug, owner, alerts, rejected, rules, stock }: { slug: string; owner: boolean; stock: boolean; alerts: AlertItem[]; rejected: RejectedItem[]; rules: Rules }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fresh = alerts.filter((a) => !a.seen && !a.resolved);
  const old = alerts.filter((a) => a.seen || a.resolved);
  const see = (id: string | null) => start(async () => { const r = await safely(seeAlerts(slug, id)); setError(r.error ?? null); });

  return (
    <div className="grid gap-6">
      {error ? <ErrorNote text={error} /> : null}

      {!fresh.length && !rejected.length ? (
        <Card className="overflow-hidden p-0 text-center">
          <Awning className="h-7 [--awning-b:#bae6fd]" />
          <div className="grid justify-items-center gap-2 px-5 pb-8 pt-6">
            <span aria-hidden className="grid size-18 place-items-center rounded-full bg-good-bg text-good"><Check className="size-10" strokeWidth={2.6} /></span>
            <h2 className="mt-1 font-display text-2xl font-bold">كل شي تمام</h2>
            <p className="max-w-xs text-ink-3">ما فيه شي يحتاجك الحين. لو صار شي غريب في الكاش أو الطلبات بيطلع لك هنا.</p>
          </div>
        </Card>
      ) : null}

      {fresh.length ? (
        <section className="grid gap-2.5">
          <div className="flex min-h-12 items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold">الجديد <Badge className="num">{fresh.length}</Badge></h2>
            {owner && fresh.length > 1 ? <Button variant="ghost" className="-me-2 px-3" disabled={pending} onClick={() => see(null)}><CheckCheck /> شفتها كلها</Button> : null}
          </div>
          <ul className="grid gap-2.5">
            {fresh.map((a) => (
              <Row key={a.id} a={a} action={owner ? <Button size="sm" variant="secondary" disabled={pending} onClick={() => see(a.id)}><Check /> شفته</Button> : null} />
            ))}
          </ul>
          {!owner ? <p className="text-sm text-ink-3">المالك بس يعلّم إنه شاف التنبيه.</p> : null}
        </section>
      ) : null}

      {rejected.length ? (
        <section className="grid gap-2.5">
          <h2 className="font-display text-lg font-bold">طلبات ما انقبلت</h2>
          <p className="text-sm text-ink-3">الموظف باعها والجهاز ما قدر يرفعها. سجّلها طلب جديد لو الفلوس انقبضت، وبعدها اقفلها هنا.</p>
          <ul className="grid gap-2">{rejected.map((r) => <Rejected key={r.id} slug={slug} r={r} />)}</ul>
        </section>
      ) : null}

      {old.length ? (
        <details className="group">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-xl font-display text-lg font-bold [&::-webkit-details-marker]:hidden">
            القديم <Badge tone="muted" className="num">{old.length}</Badge><ChevronDown aria-hidden className="ms-auto size-5 text-ink-3 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="mt-2 grid gap-2.5">{old.map((a) => <Row key={a.id} a={a} />)}</ul>
        </details>
      ) : null}

      <RulesForm slug={slug} rules={rules} stock={stock} />
    </div>
  );
}

/** مين، وكام، ووش المطلوب. الأحمر للي فيه فلوس ناقصة بس */
function Row({ a, action }: { a: AlertItem; action?: React.ReactNode }) {
  const done = a.seen || a.resolved;
  return (
    <li className="grid gap-3 rounded-[var(--radius-card)] bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-line/70">
      <div className="flex items-start gap-3">
        <IconTile icon={a.severity === "bad" ? ShieldAlert : Info} tone={done ? "muted" : a.severity === "bad" ? "bad" : "info"} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-display text-lg font-bold leading-snug">{a.title}</h3>
            {a.amount ? <p className={cn("shrink-0 font-display text-lg font-bold leading-snug", !done && a.severity === "bad" && "text-bad")}><span className="num">{money(a.amount)}</span> <small className="text-xs font-semibold">ر.س</small></p> : null}
          </div>
          <p className="mt-0.5 leading-relaxed text-ink-2">{a.text}</p>
        </div>
      </div>
      {a.todo && !done ? <p className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2.5 text-sm font-semibold"><ArrowLeft aria-hidden className="size-4 shrink-0 text-sky-700" /> {a.todo}</p> : null}
      <div className="flex min-h-10 items-center gap-2.5">
        {a.who ? <Avatar name={a.who} className="size-9 text-base" /> : null}
        <p className="min-w-0 flex-1 text-sm leading-snug text-ink-3">
          {a.who ? <b className="block font-semibold text-ink">{a.who}</b> : null}
          {a.truck ? <span className="block">{a.truck}</span> : null}<span className="whitespace-nowrap">{riyadhTime(a.at)}</span>{a.resolved ? " · انحل لحاله" : null}
        </p>
        {action}
      </div>
    </li>
  );
}

function Rejected({ slug, r }: { slug: string; r: RejectedItem }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <li className="grid gap-3 rounded-[var(--radius-card)] bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-line/70">
      <div className="flex items-start gap-3">
        <IconTile icon={PackageX} tone="bad" />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-snug">{r.items || "طلب"}</h3>
          <p className="mt-0.5 text-sm font-semibold text-bad">{r.reason}</p>
          <p className="text-sm text-ink-3">{[r.who, r.payment, r.car, riyadhTime(r.at)].filter(Boolean).join(" · ")}</p>
        </div>
        {r.total !== null ? <span className="num shrink-0 font-display text-lg font-bold">{money(r.total)} <small className="text-xs font-normal text-ink-3">ر.س</small></span> : null}
      </div>
      {open ? (
        <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const x = await safely(closeRejected(slug, r.id, note)); setError(x.error ?? null); }); }}>
          <Input autoFocus value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder="إيش سويت فيه؟" aria-label="إيش سويت فيه؟" />
          <Button type="submit" disabled={pending || !note.trim()}>{pending ? <LoaderCircle className="animate-spin" /> : null} اقفله</Button>
        </form>
      ) : <Button variant="secondary" onClick={() => setOpen(true)}>راجعته</Button>}
      {error ? <ErrorNote text={error} /> : null}
    </li>
  );
}

type Field = { key: Exclude<keyof Rules, "blind_count" | "stock_required">; label: string; unit: string };
const FIELDS: Field[] = [
  { key: "shortage_limit", label: "نبّهني لو العجز أو الزيادة أكثر من", unit: "ر.س" },
  { key: "expense_limit", label: "مصاريف المندوب من الدرج في الوردية أكثر من", unit: "ر.س" },
  { key: "cancel_pct", label: "نبّهني لو إلغاءات الموظف أكثر من", unit: "%" },
  { key: "cancel_min", label: "وعلى الأقل", unit: "إلغاءات" },
  { key: "discount_limit", label: "أقصى خصم للمندوب بدون رمز المدير", unit: "%" },
  { key: "discount_pct", label: "نبّهني لو خصومات الموظف أكثر من", unit: "% من بيعه" },
  { key: "unpaid_minutes", label: "طلب جاهز وما اندفع بعد", unit: "دقيقة" },
  { key: "open_hours", label: "وردية مفتوحة أكثر من", unit: "ساعة" },
];
const STOCK_FIELDS: Field[] = [
  { key: "stock_pct", label: "نبّهني لو البضاعة الناقصة أكثر من", unit: "% من البيع" },
  { key: "stock_units", label: "وأكثر من", unit: "حبات" },
];

function RulesForm({ slug, rules, stock }: { slug: string; rules: Rules; stock: boolean }) {
  const shown = stock ? [...FIELDS, ...STOCK_FIELDS] : FIELDS;
  const [required, setRequired] = useState(rules.stock_required);
  const [blind, setBlind] = useState(rules.blind_count);
  const [v, setV] = useState(() => Object.fromEntries([...FIELDS, ...STOCK_FIELDS].map((f) => [f.key, String(rules[f.key])])));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <details className="group rounded-[var(--radius-card)] bg-card shadow-[var(--shadow-card)] ring-1 ring-line/70">
      <summary className="flex min-h-18 cursor-pointer list-none items-center gap-3 rounded-[var(--radius-card)] px-4 font-display text-lg font-bold [&::-webkit-details-marker]:hidden">
        <IconTile icon={SlidersHorizontal} /> متى يوصلك تنبيه؟ <ChevronDown aria-hidden className="ms-auto size-5 text-ink-3 transition-transform group-open:rotate-180" />
      </summary>
      <form className="grid gap-3 border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await safely(saveAlertRules(slug, { blind_count: blind, stock_required: required, ...v })); setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: "انحفظ" }); }); }}>
        <div className="flex min-h-14 items-center gap-3 rounded-2xl bg-muted px-4 py-2">
          <Label htmlFor="blind" className="flex-1 leading-relaxed">المندوب يعدّ الدرج من غير ما يشوف الكاش المفروض (الأفضل)</Label>
          <Switch id="blind" size="lg" checked={blind} onCheckedChange={setBlind} />
        </div>
        {stock ? (
          <div className="flex min-h-14 items-center gap-3 rounded-2xl bg-muted px-4 py-2">
            <Label htmlFor="stock-required" className="flex-1 leading-relaxed">نبّهني لو الوردية تقفّلت والبضاعة ما انعدّت</Label>
            <Switch id="stock-required" size="lg" checked={required} onCheckedChange={setRequired} />
          </div>
        ) : null}
        {shown.map((f) => (
          <div key={f.key} className="flex items-center gap-3">
            <Label htmlFor={f.key} className="flex-1 leading-relaxed">{f.label}</Label>
            <Input id={f.key} inputMode="decimal" dir="ltr" value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: normalizeNumber(e.target.value) })} className="num w-20 text-center font-bold" />
            <span className="w-14 text-sm text-ink-3">{f.unit}</span>
          </div>
        ))}
        <Button type="submit" size="lg" disabled={pending || shown.some((f) => v[f.key] === "")}>{pending ? <LoaderCircle className="animate-spin" /> : null} احفظ</Button>
        {msg ? <Notice tone={msg.ok ? "good" : "bad"} icon={msg.ok ? CircleCheck : CircleAlert} role={msg.ok ? "status" : "alert"}>{msg.text}</Notice> : null}
      </form>
    </details>
  );
}
