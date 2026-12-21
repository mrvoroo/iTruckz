"use server";

import { headers } from "next/headers";
import { refresh } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { publicOrigin } from "@/lib/host";
import { platformBase } from "@/lib/platform";
import { emailSchema } from "@/lib/validation";

export type AuthResult = { ok?: boolean; error?: string };

const tooMany = (m: string, status?: number) => status === 429 || /rate limit|too many/i.test(m);

/** الخطوة 1: رابط دخول على الإيميل. ما بنعملش حساب جديد، وما بنقولش لو الإيميل مسجّل ولا لأ */
export async function sendPlatformLink(email: string): Promise<AuthResult> {
  const base = platformBase();
  const parsed = emailSchema.safeParse(email);
  if (!base || !parsed.success) return { error: "اكتب إيميل صحيح" };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { shouldCreateUser: false, emailRedirectTo: `${publicOrigin(await headers())}/auth/callback?next=${encodeURIComponent(base)}` },
  });
  if (error && tooMany(error.message, error.status)) return { error: "محاولات كتير. استنى شوية وجرّب تاني" };
  return { ok: true };
}

async function adminPending() {
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("platform_admin_status");
  return data === "needs_mfa" || data === "ok" ? supabase : null;
}

/** الخطوة 2 (أول مرة): ربط تطبيق المصادقة. بيرجّع QR والسر لو الكاميرا مش متاحة */
export async function startTotp(): Promise<{ factorId?: string; qr?: string; secret?: string; error?: string }> {
  const supabase = await adminPending();
  if (!supabase) return { error: "غير مسموح" };
  const { data: list } = await supabase.auth.mfa.listFactors();
  if ((list?.totp?.length ?? 0) > 0) return { error: "التطبيق مربوط خلاص. اكتب الكود" };
  // محاولة ربط قديمة ما كملتش: نشيلها ونبدأ من جديد
  for (const f of list?.all ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "iTruckz" });
  if (error || !data) return { error: "ما قدرناش نجهّز الربط. جرّب تاني" };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** الخطوة 2: كود الـ 6 أرقام من التطبيق ← الجلسة تبقى aal2 */
export async function verifyTotp(code: string, factorId?: string): Promise<AuthResult> {
  if (!/^\d{6}$/.test(code)) return { error: "الكود 6 أرقام" };
  const supabase = await adminPending();
  if (!supabase) return { error: "غير مسموح" };
  let id = factorId;
  if (!id) {
    const { data } = await supabase.auth.mfa.listFactors();
    id = data?.totp?.[0]?.id;
  }
  if (!id) return { error: "اربط التطبيق الأول" };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code });
  if (error) return { error: tooMany(error.message, error.status) ? "محاولات كتير. استنى شوية" : "الكود غلط أو انتهى. جرّب الكود الجديد" };
  refresh();
  return { ok: true };
}
