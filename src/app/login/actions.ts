"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, homeFor } from "@/lib/session";
import { emailSchema, otpSchema, signupSchema, firstError } from "@/lib/validation";
import { SLUG_RE, slugAlternatives } from "@/lib/slug";
import { safeNext } from "@/lib/host";

export type ActionResult = { ok?: boolean; error?: string };

function authError(message: string, status?: number): string {
  if (status === 429 || /rate limit|too many/i.test(message)) return "طلبات كثير. استنى دقيقة وجرّب تاني";
  if (/expired|invalid/i.test(message)) return "الكود غلط أو انتهى. اطلب كود جديد";
  return "حصلت مشكلة. جرّب تاني";
}

/** رابط الرجوع من الإيميل على نفس الدومين اللي المالك فاتح منه */
async function callbackUrl(next?: string): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const n = safeNext(next);
  return `${proto}://${host}/auth/callback${n ? `?next=${encodeURIComponent(n)}` : ""}`;
}

/**
 * الخطوة 1: نبعت إيميل الدخول (ينشئ الحساب لو جديد).
 * الإيميل فيه زرار دخول، وفيه كمان كود 6 أرقام لما نضبط قالب الإيميل (يحتاج SMTP خاص).
 */
export async function sendCode(email: string, next?: string): Promise<ActionResult> {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { shouldCreateUser: true, emailRedirectTo: await callbackUrl(next) },
  });
  if (error) return { error: authError(error.message, error.status) };
  return { ok: true };
}

/** الخطوة 2: نتأكد من الكود، ونوديه لعربته أو لصفحة التسجيل */
export async function verifyCode(email: string, token: string, next?: string): Promise<ActionResult> {
  const parsed = otpSchema.safeParse({ email, token });
  if (!parsed.success) return { error: firstError(parsed.error) };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.verifyOtp({ email: parsed.data.email, token: parsed.data.token, type: "email" });
  if (error) return { error: authError(error.message, error.status) };

  const me = await currentMember();
  if (!me?.member) redirect("/signup");
  const n = safeNext(next);
  if (n) redirect(n);
  redirect(await homeFor(me.member.tenant.slug));
}

export async function signOut(): Promise<void> {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}

/** هل الرابط متاح؟ مع بدائل لو مأخوذ */
export async function checkSlug(slug: string): Promise<{ available: boolean; alternatives: string[] }> {
  const s = slug.trim().toLowerCase();
  if (!SLUG_RE.test(s)) return { available: false, alternatives: [] };
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("slug_available", { p_slug: s });
  if (data) return { available: true, alternatives: [] };
  const alts: string[] = [];
  for (const a of slugAlternatives(s)) {
    const { data: ok } = await supabase.rpc("slug_available", { p_slug: a });
    if (ok) alts.push(a);
  }
  return { available: false, alternatives: alts.slice(0, 2) };
}

/** الخطوة 3: تسجيل العربة (العميل + أول عربة + المالك + قالب المنيو) */
export async function createTenant(input: unknown): Promise<ActionResult> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const me = await currentMember();
  if (!me) redirect("/login");
  if (me.member) redirect(await homeFor(me.member.tenant.slug));

  const supabase = await supabaseServer();
  const v = parsed.data;
  const { error } = await supabase.rpc("create_tenant", {
    p_name: v.name,
    p_slug: v.slug,
    p_business_type: v.businessType,
    p_display_name: v.displayName,
  });
  if (error) {
    if (error.message.includes("slug_unavailable")) return { error: "الرابط ده اتاخد. اختار رابط ثاني" };
    if (error.message.includes("already_member")) redirect("/login");
    return { error: "ما قدرنا نسجّل العربة. جرّب تاني" };
  }
  redirect(await homeFor(v.slug));
}
