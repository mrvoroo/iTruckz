import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Truck } from "lucide-react";
import { cn } from "@/lib/utils";

/** شعار iTruckz: ترك تحت مظلته */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#0369a1] pt-1.5 text-white", className)}>
      <span className="awning absolute inset-x-0 top-0 h-[30%] [--awning-a:#fbb224] [--drop:4px] [--w:14px]" />
      <Truck className="size-[52%]" strokeWidth={2.2} />
    </span>
  );
}

/** مظلة الشباك: تنحط فوق الكروت المهمة */
export function Awning({ className }: { className?: string }) {
  return <div aria-hidden className={cn("awning h-9 w-full", className)} />;
}

/** لوحة الليل: الرقم الأهم في الصفحة، تحت المظلة. مرة وحدة في الشاشة */
export function NightPanel({ label, className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="relative overflow-hidden rounded-[26px] bg-night-900 text-night-ink shadow-xl shadow-night-900/25">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(28rem_16rem_at_15%_0%,rgb(251_178_36/0.20),transparent_70%)]" />
      <Awning className="relative h-6" />
      <div className={cn("relative grid gap-4 p-5 sm:p-6", className)}>{children}</div>
    </section>
  );
}

/** قائمة في كرت واحد وبين السطور خط */
export const listCard = "divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-card shadow-[var(--shadow-card)] ring-1 ring-line/70";

export function Card({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-[var(--radius-card)] bg-card p-5 shadow-[var(--shadow-card)] ring-1 ring-line/70", className)} {...p} />;
}

type Tone = "good" | "warn" | "bad" | "info" | "muted";
const TONES: Record<Tone, string> = {
  good: "bg-good-bg text-good", warn: "bg-warn-bg text-warn", bad: "bg-bad-bg text-bad", info: "bg-sky-100 text-sky-800", muted: "bg-muted text-ink-2",
};

export function Badge({ tone = "info", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold", TONES[tone], className)}>{children}</span>;
}

/** رسالة في مكانها: وش صار، ووش تسوي */
export function Notice({ tone = "info", icon: Icon, role, className, children }: { tone?: Tone; icon?: LucideIcon; role?: "alert" | "status"; className?: string; children: ReactNode }) {
  return (
    <div role={role} className={cn("flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm font-semibold leading-relaxed", TONES[tone], className)}>
      {Icon ? <Icon aria-hidden className="mt-0.5 size-4.5 shrink-0" /> : null}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** أيقونة في مربع ملوّن (رؤوس القوائم) */
export function IconTile({ icon: Icon, tone = "info", className }: { icon: LucideIcon; tone?: Tone; className?: string }) {
  return <span aria-hidden className={cn("grid size-11 shrink-0 place-items-center rounded-[14px]", TONES[tone], className)}><Icon className="size-5" /></span>;
}

/** أول حرف من الاسم. اللون ثابت للشخص نفسه عشان ينعرف بسرعة */
const FACES = ["bg-sky-700 text-white", "bg-[#0f766e] text-white", "bg-[#9a5b00] text-white", "bg-[#a3324b] text-white", "bg-[#35608a] text-white"];
export function Avatar({ name, className }: { name: string; className?: string }) {
  const n = name.trim();
  const hash = [...n].reduce((s, c) => s + (c.codePointAt(0) ?? 0), 0);
  return <span aria-hidden className={cn("grid size-11 shrink-0 place-items-center rounded-full font-display text-lg font-bold", FACES[hash % FACES.length], className)}>{n.charAt(0)}</span>;
}

/** اختيار من كذا خيار (عربة، مدينة، نوع): 48px ويتقري لقارئ الشاشة */
export function Choice({ on, className, role = "radio", ...p }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "role"> & { on: boolean; role?: "radio" | "tab" | "checkbox" }) {
  return (
    <button type="button" role={role} aria-checked={role === "tab" ? undefined : on} aria-selected={role === "tab" ? on : undefined}
      className={cn("inline-flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-full border-2 px-4 text-sm font-semibold transition-colors duration-150 disabled:opacity-50",
        on ? "border-sky-700 bg-sky-700 text-white" : "border-line bg-card text-ink-2 hover:border-sky-200", className)}
      {...p} />
  );
}

/** فاضي: وش هذا المكان، ووش الخطوة الجاية */
export function EmptyState({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed border-line px-5 py-8 text-center">
      <span aria-hidden className="grid size-14 place-items-center rounded-2xl bg-sky-100 text-sky-800"><Icon className="size-7" /></span>
      <div>
        <p className="font-display text-lg font-bold">{title}</p>
        {text ? <p className="mt-1 text-ink-3">{text}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** هيكل التحميل: نفس شكل الصفحة، فما تنط لما توصل البيانات */
export function PageSkeleton({ rows = 3, width = "max-w-xl", dark }: { rows?: number; width?: string; dark?: boolean }) {
  return (
    <div className={cn(dark && "dark min-h-dvh bg-background text-foreground")} role="status" aria-label="جاري التحميل">
      <div className="border-b border-line"><div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-5"><div className="skeleton size-9" /><div className="skeleton h-5 w-32" /></div></div>
      <div className={cn("mx-auto grid gap-4 p-5", width)}>
        <div className="skeleton h-7 w-40" />
        <div className="skeleton h-5 w-64 max-w-full" />
        {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton h-24 !rounded-[var(--radius-card)]" />)}
      </div>
    </div>
  );
}
