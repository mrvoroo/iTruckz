import Link from "next/link";
import { ChefHat, ClipboardList, LayoutDashboard, PlusCircle, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

type Tab = "order" | "orders" | "kitchen" | "shift";

// التنقل في وضع الشغل. المندوب: طلب جديد/الطلبات · المطبخ: المطبخ بس · المدير: الكل + زر الإدارة
export function OrdersNav({ base, active, role, truckName }: { base: string; active: Tab; role: string; truckName?: string }) {
  const manager = role === "owner" || role === "admin";
  const tabs: { key: Tab; href: string; icon: React.ReactNode; label: string }[] = [
    ...(role !== "kitchen" ? [
      { key: "order" as const, href: `${base}/order`, icon: <PlusCircle className="size-5" />, label: "طلب جديد" },
      { key: "orders" as const, href: `${base}/orders`, icon: <ClipboardList className="size-5" />, label: "الطلبات" },
    ] : []),
    ...(manager || role === "kitchen" ? [{ key: "kitchen" as const, href: `${base}/kitchen`, icon: <ChefHat className="size-5" />, label: "المطبخ" }] : []),
    ...(role !== "kitchen" ? [{ key: "shift" as const, href: `${base}/shift`, icon: <Wallet className="size-5" />, label: "الوردية" }] : []),
  ];
  return (
    <div className="grid gap-1.5">
      {tabs.length > 1 ? (
        <nav className="flex gap-1 rounded-2xl bg-muted p-1">
          {tabs.map((t) => (
            <Link key={t.key} href={t.href} aria-current={active === t.key ? "page" : undefined}
              className={cn("flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-semibold sm:flex-row sm:gap-1.5 sm:text-base", active === t.key ? "bg-card text-sky-800 shadow-sm" : "text-ink-3")}>
              {t.icon} {t.label}
            </Link>
          ))}
        </nav>
      ) : null}
      <div className="flex items-center justify-center gap-3 text-xs text-ink-3">
        {truckName ? <span>{truckName}</span> : null}
        {manager ? (
          <Link href={base || "/"} className="inline-flex h-12 items-center gap-2 rounded-xl bg-sky-50 px-4 text-sm font-semibold text-sky-800 ring-1 ring-sky-200"><LayoutDashboard className="size-4.5" /> الإدارة: الموظفين والمنيو والتقارير</Link>
        ) : null}
      </div>
    </div>
  );
}
