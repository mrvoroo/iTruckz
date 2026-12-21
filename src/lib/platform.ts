import "server-only";
import { notFound } from "next/navigation";
import { PLATFORM_SECRET_RE } from "./host";
import { supabaseServer } from "./supabase/server";
import { supabaseConfigured } from "./env";

/** بداية روابط لوحة المطوّر (الرابط السري). null = اللوحة مقفولة */
export function platformBase(): string | null {
  const s = process.env.PLATFORM_PATH ?? "";
  return PLATFORM_SECRET_RE.test(s) ? `/${s}` : null;
}

export type Gate = { state: "login" } | { state: "mfa"; enrolled: boolean } | { state: "ok"; email: string };

/**
 * بوابة اللوحة: لازم رابط سري + دخول بالإيميل + كود تطبيق المصادقة (aal2).
 * أي حد مسجّل دخول ومش مطوّر يشوف «الصفحة مش موجودة» (ما نكشفش إن اللوحة هنا).
 */
export async function platformGate(): Promise<Gate> {
  if (!platformBase() || !supabaseConfigured) notFound();
  const supabase = await supabaseServer();
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return { state: "login" };
  const { data: status } = await supabase.rpc("platform_admin_status");
  if (status === "ok") return { state: "ok", email: u.user.email ?? "" };
  if (status !== "needs_mfa") notFound();
  const { data: f } = await supabase.auth.mfa.listFactors();
  return { state: "mfa", enrolled: (f?.totp?.length ?? 0) > 0 };
}
