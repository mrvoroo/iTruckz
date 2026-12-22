import Link from "next/link";
import { ChevronLeft, ShieldAlert } from "lucide-react";
import { IconTile } from "@/components/kit";
import { supabaseServer } from "@/lib/supabase/server";

/** سطر في رئيسية المدير: كم تنبيه ما اتشاف. مفيش جديد = ما بيظهرش */
export async function AlertsBanner({ tenantId, base }: { tenantId: string; base: string }) {
  const supabase = await supabaseServer();
  await supabase.rpc("scan_alerts", { p_tenant: tenantId });
  const { count } = await supabase.from("alerts").select("id", { count: "exact", head: true }).is("seen_at", null).is("resolved_at", null);
  if (!count) return null;
  return (
    <Link href={`${base}/alerts`} className="flex min-h-18 items-center gap-3 rounded-[var(--radius-card)] bg-card px-4 py-3 shadow-[var(--shadow-card)] ring-1 ring-line/70 transition-transform duration-150 active:scale-[0.98]">
      <IconTile icon={ShieldAlert} tone="bad" />
      <span className="flex-1 leading-snug"><b className="block font-display text-lg font-bold"><span className="num">{count}</span> {count === 1 ? "تنبيه جديد" : count <= 10 ? "تنبيهات جديدة" : "تنبيه جديد"}</b><span className="text-sm text-ink-3">شوف مين، وكم، ووش المطلوب</span></span>
      <ChevronLeft aria-hidden className="size-5 text-ink-3" />
    </Link>
  );
}
