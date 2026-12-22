import "server-only";
import { supabaseServer } from "@/lib/supabase/server";
import { isManager, type Membership } from "@/lib/session";

/** حد خصم الموظف، والمدراء اللي يقدرون يوافقون برمزهم (المالك ما له رمز) */
export async function discountRules(m: Membership): Promise<{ limit: number; manager: boolean; approvers: { id: string; name: string }[] }> {
  if (isManager(m.role)) return { limit: 100, manager: true, approvers: [] };
  const supabase = await supabaseServer();
  const [{ data: limit }, { data: admins }] = await Promise.all([
    supabase.rpc("discount_limit", { p_tenant: m.tenant.id }),
    supabase.from("memberships").select("id, display_name").eq("role", "admin").eq("active", true).order("display_name"),
  ]);
  return { limit: Number(limit ?? 0), manager: false, approvers: (admins ?? []).map((a) => ({ id: a.id, name: a.display_name })) };
}
