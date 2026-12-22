import Link from "next/link";
import { ChevronLeft, ChevronRight, CircleAlert, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { Card, Notice } from "@/components/kit";
import { TruckHeader } from "@/components/truck/truck-header";
import { money } from "@/components/orders/labels";
import { cn } from "@/lib/utils";
import { PERIODS, rangeLabel, reportQuery } from "@/lib/reports";
import type { ReportCtx } from "@/lib/report-data";
import { CustomRange } from "./custom-range";
import { ScrollChips } from "./scroll-chips";

/** رقم بفاصلة الآلاف، والسالب بعلامة واضحة */
export function sar(v: number | null | undefined): string {
  const n = v ?? 0, [a, b] = money(Math.abs(n)).split(".");
  return `${n < 0 ? "−" : ""}${a.replace(/\B(?=(\d{3})+$)/g, ",")}${b ? `.${b}` : ""}`;
}
/** ريالات من غير هللات للأماكن الضيقة. الرقم الكامل في الطلبات وراه */
export const round = (v: number) => sar(Math.round(v));

/** نص عرض الشاشة على الكمبيوتر، وكامل على الجوال */
export const HALF = "lg:col-span-1!";

export function ReportShell({ ctx, title, subtitle, view = "", keep = {}, filters = true, trucks = true, children }: {
  ctx: ReportCtx; title: string; subtitle?: string; view?: string; keep?: Record<string, string>; filters?: boolean; trucks?: boolean; children: React.ReactNode;
}) {
  const { base, range, truck } = ctx;
  const path = `${base}/reports${view && `/${view}`}`;
  const back = view === "" ? { href: base || "/", label: "الرئيسية" } : { href: ctx.link(), label: "التقارير" };
  return (
    <>
      <TruckHeader help="reports" name={ctx.m.tenant.name} home={base || "/"} />
      <main className="mx-auto grid max-w-3xl grid-cols-1 items-start gap-4 p-4 pb-12 sm:p-5 lg:max-w-5xl lg:grid-cols-2 lg:gap-5 lg:*:col-span-2">
        <div>
          <Link href={back.href} className="-mt-2 inline-flex min-h-12 items-center gap-1 rounded-lg pe-3 text-sm font-semibold text-sky-700"><ChevronRight className="size-4" /> {back.label}</Link>
          <h1 className="font-display text-3xl font-bold">{title}</h1>
          {subtitle ? <p className="mt-1 text-ink-3">{subtitle}</p> : null}
        </div>
        {filters ? (
          <div className="grid gap-2">
            <Chips label="الفترة" items={PERIODS.map((p) => ({ key: p.key, label: p.label, on: range.key === p.key, href: `${path}?${reportQuery({ ...range, key: p.key }, truck, keep)}` }))}>
              <CustomRange path={path} range={range} max={ctx.today} truck={truck} keep={keep} />
            </Chips>
            {trucks && ctx.trucks.length > 1 ? (
              <Chips label="العربة" small items={[{ id: null, name: "كل العربات" }, ...ctx.trucks].map((t) => ({ key: t.id ?? "all", label: t.name, on: truck === t.id, href: `${path}?${reportQuery(range, t.id, keep)}` }))} />
            ) : null}
            {range.key !== "today" && range.key !== "yesterday" ? <p className="px-1 text-sm text-ink-3">{rangeLabel(range)}</p> : null}
          </div>
        ) : null}
        {children}
      </main>
    </>
  );
}

export function Chips({ label, items, small, children }: { label: string; items: { key: string; label: string; href: string; on: boolean }[]; small?: boolean; children?: React.ReactNode }) {
  return (
    <ScrollChips label={label}>
      {items.map((x) => (
        <Link key={x.key} href={x.href} aria-current={x.on ? "page" : undefined} scroll={false}
          className={cn("inline-flex min-h-12 shrink-0 items-center rounded-full border-2 px-4 text-sm font-semibold transition-colors duration-150",
            x.on ? (small ? "border-sky-700 bg-sky-100 text-sky-800" : "border-sky-700 bg-sky-700 text-white") : "border-line bg-card text-ink-2 hover:border-sky-200")}>
          {x.label}
        </Link>
      ))}
      {children}
    </ScrollChips>
  );
}

export function Section({ title, hint, children, className }: { title: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("grid grid-cols-1 gap-4", HALF, className)}>
      <div>
        <h2 className="font-display text-lg font-bold">{title}</h2>
        {hint ? <p className="mt-0.5 text-sm text-ink-3">{hint}</p> : null}
      </div>
      {children}
    </Card>
  );
}

export function Failed() {
  return <Notice tone="bad" icon={CircleAlert} role="alert">ما قدرنا نجيب التقرير. تأكد من النت وحدّث الصفحة.</Notice>;
}

/** الفرق عن الفترة اللي قبلها: سهم وكلمة ورقم، مو لون بس */
export function Delta({ change, vs, dark }: { change: number; vs: string; dark?: boolean }) {
  const up = change >= 0, Icon = up ? TrendingUp : TrendingDown;
  if (change === 0) return <p className={cn("text-sm", dark ? "text-night-ink-2" : "text-ink-3")}>نفس {vs}</p>;
  return (
    <p className={cn("flex flex-wrap items-center gap-x-1.5 text-sm font-semibold", dark ? (up ? "text-[#8df0a4]" : "text-[#ffb4ae]") : up ? "text-good" : "text-bad")}>
      <Icon aria-hidden className="size-4.5" />
      <span>{up ? "أكثر" : "أقل"} بـ <span className="num">{sar(Math.abs(change))}</span> ر.س</span>
      <span className={cn("font-normal", dark ? "text-night-ink-2" : "text-ink-3")}>من {vs}</span>
    </p>
  );
}

/** رقم كبير في مربع. لو معه رابط: دوسة تفتح الطلبات اللي وراه */
export function Tile({ label, value, unit = "ر.س", href, tone, hint }: { label: string; value: string; unit?: string; href?: string; tone?: "bad" | "good"; hint?: React.ReactNode }) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-1 text-sm text-ink-3">{label}{href ? <ChevronLeft aria-hidden className="size-4 shrink-0 text-sky-700" /> : null}</span>
      <span className={cn("font-display text-2xl font-bold leading-tight", tone === "bad" && "text-bad", tone === "good" && "text-good")}><span className="num">{value}</span>{unit ? <small className="ms-1 text-sm font-normal text-ink-3">{unit}</small> : null}</span>
      {hint ? <span className="text-xs text-ink-3">{hint}</span> : null}
    </>
  );
  const cls = "grid min-h-20 content-center gap-1 rounded-2xl bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-line/70";
  return href ? <Link href={href} className={cn(cls, "transition-transform duration-150 active:scale-[0.98]")}>{body}</Link> : <div className={cls}>{body}</div>;
}

export type Line = { label: string; value: number; before?: number; href?: string; total?: boolean; note?: string };
/** قائمة حساب: كل سطر رقم، والمجموع بخط فوقه. before = عمود الفترة اللي قبلها */
export function Statement({ lines, compare }: { lines: Line[]; compare?: string }) {
  return (
    <div>
      {compare ? <p className="mb-1 flex justify-between gap-3 text-xs text-ink-3"><span>ر.س</span><span>بالرمادي: {compare}</span></p> : null}
      <dl>
        {lines.map((l) => {
          const link = l.href && l.value !== 0 ? l.href : null;
          const row = (
            <>
              <dt className={cn("min-w-0 flex-1 leading-snug", l.total ? "font-display text-lg font-bold" : "text-ink-2")}>{link ? <Link href={link} aria-label={`الطلبات ورا ${l.label}`} className="absolute inset-0 rounded-lg" /> : null}{l.label}{l.note ? <span className="block font-body text-xs font-normal text-ink-3">{l.note}</span> : null}</dt>
              <dd className="flex items-baseline gap-3">
                {compare && l.before !== undefined ? <span className="num hidden text-sm text-ink-3 min-[380px]:inline">{sar(l.before)}</span> : null}
                <span className={cn("num min-w-16 text-end font-display font-bold", l.total ? "text-xl" : "text-base", l.value < 0 && l.total && "text-bad")}>{sar(l.value)}</span>
                <ChevronLeft aria-hidden className={cn("-me-1 size-4 shrink-0 self-center text-sky-700", !link && "invisible")} />
              </dd>
            </>
          );
          return <div key={l.label} className={cn("relative flex min-h-12 items-center gap-3 py-1.5", l.total ? "border-t-2 border-ink/15" : "border-t border-line first:border-t-0")}>{row}</div>;
        })}
      </dl>
    </div>
  );
}

/** قائمة مرتبة بعمود رفيع بلون واحد، والقيمة مكتوبة جنبه */
export function Ranked({ rows, unit = "" }: { rows: { key: string; name: string; value: number; sub?: React.ReactNode; href?: string }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="grid gap-1">
      {rows.map((r) => {
        const body = (
          <>
            <span className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span>
              <span className="shrink-0 font-display font-bold"><span className="num">{sar(r.value)}</span>{unit ? <small className="ms-1 font-normal text-ink-3">{unit}</small> : null}</span>
              {r.href ? <ChevronLeft aria-hidden className="size-4 shrink-0 self-center text-sky-700" /> : null}
            </span>
            <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-sky-600" style={{ width: `${r.value > 0 ? Math.max(2, (r.value / max) * 100) : 0}%` }} /></span>
            {r.sub ? <span className="text-xs text-ink-3">{r.sub}</span> : null}
          </>
        );
        return <li key={r.key}>{r.href ? <Link href={r.href} className="grid min-h-12 content-center gap-1 rounded-lg py-1.5">{body}</Link> : <div className="grid min-h-12 content-center gap-1 py-1.5">{body}</div>}</li>;
      })}
    </ul>
  );
}

/** سطر «سؤال» في أول شاشة: السؤال، وجوابه القصير، ودوسة للتفاصيل */
export function Question({ href, icon: Icon, title, answer }: { href: string; icon: LucideIcon; title: string; answer: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex min-h-18 items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-sky-50 active:bg-sky-50">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-sky-100 text-sky-800"><Icon className="size-5" /></span>
        <span className="min-w-0 flex-1"><b className="block font-display text-base font-bold">{title}</b><span className="block truncate text-sm text-ink-3">{answer}</span></span>
        <ChevronLeft aria-hidden className="size-5 shrink-0 text-ink-3" />
      </Link>
    </li>
  );
}

export const truckName = (ctx: ReportCtx) => ctx.trucks.find((t) => t.id === ctx.truck)?.name ?? (ctx.trucks.length > 1 ? "كل العربات" : ctx.trucks[0]?.name ?? "");
