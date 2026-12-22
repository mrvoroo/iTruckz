import Link from "next/link";
import { Activity, BadgeDollarSign, CreditCard, LayoutDashboard, Store, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/kit";
import { SignOutButton } from "@/components/truck/sign-out-button";
import { currentMember, homeFor } from "@/lib/session";

export type PlatformTab = "overview" | "tenants" | "subscriptions" | "pricing" | "quality";

const TABS: { key: PlatformTab; path: string; label: string; icon: typeof Truck }[] = [
  { key: "overview", path: "", label: "نظرة", icon: LayoutDashboard },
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
    <div className="min-h-dvh">
      {/* هيدر الليل: يفرّق اللوحة عن شاشات العربات من أول نظرة */}
      <header className="sticky top-0 z-20 bg-night-900 text-night-ink shadow-lg shadow-night-900/20">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-5">
          <BrandMark />
          <div className="leading-tight">
            <p className="font-display text-lg font-bold">لوحة المطوّر</p>
            <p className="text-xs text-night-ink-2">أهلاً م. أحمد</p>
          </div>
          <div className="ms-auto flex items-center gap-1 [&_button]:text-night-ink-2 [&_button:hover]:bg-white/10">
            {truckUrl ? <Link href={truckUrl} className="flex h-12 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold hover:bg-white/10"><Store aria-hidden className="size-4.5" /> عربتي</Link> : null}
            <SignOutButton />
          </div>
        </div>
        <nav className="mx-auto grid max-w-6xl grid-cols-5 gap-1 px-2 pb-2 sm:flex sm:px-3" aria-label="أقسام اللوحة">
          {TABS.map((t) => (
            <Link key={t.key} href={`${base}${t.path}`} aria-current={active === t.key ? "page" : undefined}
              className={cn("flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-semibold transition-colors duration-150 sm:min-h-12 sm:flex-row sm:gap-2 sm:px-4 sm:text-base",
                active === t.key ? "bg-white text-night-900" : "text-night-ink-2 hover:bg-white/10 hover:text-white")}>
              <t.icon aria-hidden className="size-5" /> {t.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-5 p-4 pb-12 sm:p-5 sm:pb-12">{children}</main>
    </div>
  );
}
