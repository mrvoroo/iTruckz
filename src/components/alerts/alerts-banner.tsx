import Link from "next/link";
import { ChevronLeft, ShieldAlert } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";

/** سطر في رئيسية المدير: كم تنبيه ما اتشاف. مفيش جديد = ما بيظهرش */
export async function AlertsBanner({ tenantId, base }: { tenantId: string; base: string }) {
  const supabase = await supabaseServer();
  await supabase.rpc("scan_alerts", { p_tenant: tenantId });
  const { count } = await supabase.from("alerts").select("id", { count: "exact", head: true }).is("seen_at", null).is("resolved_at", null);
  if (!count) return null;
  return (
    <Link href={`${base}/alerts`} className="flex min-h-14 items-center gap-3 rounded-2xl bg-bad-bg px-4 py-3 font-semibold text-bad">
      <ShieldAlert className="size-5 shrink-0" />
      <span className="flex-1"><span className="num">{count}</span> {count === 1 ? "تنبيه جديد" : count <= 10 ? "تنبيهات جديدة" : "تنبيه جديد"}</span>
      <ChevronLeft className="size-5" />
    </Link>
  );
}
