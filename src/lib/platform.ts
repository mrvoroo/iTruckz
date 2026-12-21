import "server-only";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import { supabaseConfigured } from "./env";

/** بداية روابط لوحة المطوّر */
export const PLATFORM_BASE = "/platform";

export type Gate = { state: "mfa"; enrolled: boolean } | { state: "ok"; email: string };

/**
 * بوابة اللوحة: دخول بالإيميل (صفحة الدخول العادية) + كود تطبيق المصادقة (aal2).
 * أي حد مسجّل دخول ومش مطوّر يشوف «الصفحة مش موجودة».
 */
export async function platformGate(): Promise<Gate> {
  if (!supabaseConfigured) notFound();
  const supabase = await supabaseServer();
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) redirect(`/login?next=${encodeURIComponent(PLATFORM_BASE)}`);
  const { data: status } = await supabase.rpc("platform_admin_status");
  if (status === "ok") return { state: "ok", email: u.user.email ?? "" };
  if (status !== "needs_mfa") notFound();
  const { data: f } = await supabase.auth.mfa.listFactors();
  return { state: "mfa", enrolled: (f?.totp?.length ?? 0) > 0 };
}
