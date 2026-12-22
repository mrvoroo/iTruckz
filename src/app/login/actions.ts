"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, homeFor, landing } from "@/lib/session";
import { emailSchema, otpSchema, signupSchema, firstError } from "@/lib/validation";
import { errorText } from "@/lib/errors";
import { SLUG_RE, slugAlternatives } from "@/lib/slug";
import { safeNext, publicOrigin } from "@/lib/host";
import { TOO_MANY, emailAttempt, signupAttempt } from "@/lib/limits";

export type ActionResult = { ok?: boolean; error?: string };

function authError(message: string, status?: number): string {
  if (status === 429 || /rate limit|too many/i.test(message)) return "طلبات كثيرة. انتظر دقيقة وجرّب مرة ثانية.";
  if (/expired|invalid/i.test(message)) return "الكود غلط أو انتهى. اطلب كود جديد";
  return "ما قدرنا نكمّل الدخول. تأكد من النت وجرّب مرة ثانية.";
}

/** رابط الرجوع من الإيميل على نفس الدومين اللي المالك فاتح منه */
async function callbackUrl(next?: string): Promise<string> {
  const n = safeNext(next);
  return `${publicOrigin(await headers())}/auth/callback${n ? `?next=${encodeURIComponent(n)}` : ""}`;
}

/**
 * الخطوة 1: نبعت إيميل الدخول (ينشئ الحساب لو جديد).
 * الإيميل فيه زرار دخول، وفيه كمان كود 6 أرقام لما نضبط قالب الإيميل (يحتاج SMTP خاص).
 */
export async function sendCode(email: string, next?: string): Promise<ActionResult> {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { error: firstError(parsed.error) };
  if ((await emailAttempt("code", parsed.data)).lockedUntil) return { error: TOO_MANY };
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
  const tries = await emailAttempt("verify", parsed.data.email);
  if (tries.lockedUntil) return { error: TOO_MANY };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.verifyOtp({ email: parsed.data.email, token: parsed.data.token, type: "email" });
  if (error) return { error: authError(error.message, error.status) };
  await tries.giveBack();

  redirect((await landing(next)) ?? "/login");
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

  const tries = await signupAttempt();
  if (tries.lockedUntil) return { error: TOO_MANY };
  const supabase = await supabaseServer();
  const v = parsed.data;
  const { error } = await supabase.rpc("create_tenant", {
    p_name: v.name,
    p_slug: v.slug,
    p_business_type: v.businessType,
    p_display_name: v.displayName,
    p_city: v.city,
  });
  if (error) {
    await tries.giveBack(); // رابط مأخوذ مش محاولة
    if (error.message.includes("already_member")) redirect("/login");
    return { error: errorText(error.message, "ما قدرنا نسجّل العربة. جرّب مرة ثانية.") };
  }
  redirect(await homeFor(v.slug));
}
