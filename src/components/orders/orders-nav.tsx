import Link from "next/link";
import { ClipboardList, PlusCircle } from "lucide-react";
import { cn } from "@/lib/utils";

// التنقل بين «طلب جديد» و«الطلبات» (المندوب يعيش بين الشاشتين دول)
export function OrdersNav({ base, active, truckName }: { base: string; active: "order" | "orders"; truckName?: string }) {
  const item = (href: string, on: boolean, icon: React.ReactNode, label: string) => (
    <Link href={href} aria-current={on ? "page" : undefined}
      className={cn("flex h-12 flex-1 items-center justify-center gap-2 rounded-xl font-semibold", on ? "bg-card text-sky-800 shadow-sm" : "text-ink-3")}>
      {icon} {label}
    </Link>
  );
  return (
    <div className="grid gap-1.5">
      <nav className="flex gap-1 rounded-2xl bg-muted p-1">
        {item(`${base}/order`, active === "order", <PlusCircle className="size-5" />, "طلب جديد")}
        {item(`${base}/orders`, active === "orders", <ClipboardList className="size-5" />, "الطلبات")}
      </nav>
      {truckName ? <p className="text-center text-xs text-ink-3">{truckName}</p> : null}
    </div>
  );
}
