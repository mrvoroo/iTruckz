import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost" | "danger";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-gradient-to-br from-sky-500 to-sky-700 text-white shadow-[0_8px_20px_-10px_rgba(3,105,161,.8)] hover:brightness-105",
  secondary: "bg-white text-sky-800 border border-sky-200 hover:bg-sky-50",
  ghost: "text-ink-2 hover:bg-sky-50",
  danger: "bg-bad text-white hover:brightness-110",
};

export function Button({ variant = "primary", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={cx("inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold transition active:scale-[.98] disabled:opacity-50", VARIANTS[variant], className)}
      {...p}
    />
  );
}

export function Card({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-[var(--shadow-card)]", className)} {...p} />;
}

export function Field({ label, hint, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode }) {
  return (
    <label className={cx("grid gap-1.5", className)}>
      <span className="text-sm font-semibold text-ink-2">{label}</span>
      <input className="min-h-12 rounded-xl border border-line bg-white px-4 text-base outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-100" {...p} />
      {hint ? <span className="text-xs text-ink-3">{hint}</span> : null}
    </label>
  );
}

type Tone = "good" | "warn" | "bad" | "info";
const TONES: Record<Tone, string> = { good: "bg-good-bg text-good", warn: "bg-warn-bg text-warn", bad: "bg-bad-bg text-bad", info: "bg-sky-100 text-sky-800" };
export function Badge({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold", TONES[tone])}>{children}</span>;
}
