import Link from "next/link";
import { Activity, BadgeDollarSign, CreditCard, LayoutDashboard, ShieldCheck, Store, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { SignOutButton } from "@/components/truck/sign-out-button";
import { currentMember, homeFor } from "@/lib/session";

export type PlatformTab = "overview" | "tenants" | "subscriptions" | "pricing" | "quality";

const TABS: { key: PlatformTab; path: string; label: string; icon: typeof Truck }[] = [
  { key: "overview", path: "", label: "نظرة عامة", icon: LayoutDashboard },
  { key: "tenants", path: "/tenants", label: "التركات", icon: Truck },
  { key: "subscriptions", path: "/subscriptions", label: "الاشتراكات", icon: CreditCard },
  { key: "pricing", path: "/pricing", label: "التسعير", icon: BadgeDollarSign },
  { key: "quality", path: "/quality", label: "الجودة", icon: Activity },
];

// إطار لوحة المطوّر: هيدر + تابات
export async function PlatformShell({ base, active, children }: { base: string; active: PlatformTab | null; children: React.ReactNode }) {
  const member = (await currentMember())?.member;
  const truckUrl = member ? await homeFor(member.tenant.slug) : null;
  return (
    <div className="min-h-dvh bg-slate-50/60">
      <header className="sticky top-0 z-20 border-b border-line bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2.5 px-5">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-slate-800 to-sky-800 text-white"><ShieldCheck className="size-4.5" /></span>
          <div className="leading-tight">
            <p className="font-display text-base font-bold">لوحة المطوّر</p>
            <p className="text-xs text-ink-3">أهلاً م. أحمد</p>
          </div>
          <div className="ms-auto flex items-center gap-1">
            {truckUrl ? <Link href={truckUrl} className="flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-ink-2 hover:bg-muted"><Store className="size-4" /> عربتي</Link> : null}
            <SignOutButton />
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none]" aria-label="أقسام اللوحة">
          {TABS.map((t) => (
            <Link key={t.key} href={`${base}${t.path}`} aria-current={active === t.key ? "page" : undefined}
              className={cn("flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold transition-colors",
                active === t.key ? "bg-sky-700 text-white" : "text-ink-2 hover:bg-muted")}>
              <t.icon className="size-4" /> {t.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto grid max-w-6xl gap-5 p-5">{children}</main>
    </div>
  );
}
