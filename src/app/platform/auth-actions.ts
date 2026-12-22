"use server";

import { refresh } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";

export type AuthResult = { ok?: boolean; error?: string };

const tooMany = (m: string, status?: number) => status === 429 || /rate limit|too many/i.test(m);

async function adminPending() {
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("platform_admin_status");
  return data === "needs_mfa" || data === "ok" ? supabase : null;
}

/** أول مرة: ربط تطبيق المصادقة. بيرجّع QR والسر لو الكاميرا مش متاحة */
export async function startTotp(): Promise<{ factorId?: string; qr?: string; secret?: string; error?: string }> {
  const supabase = await adminPending();
  if (!supabase) return { error: "غير مسموح" };
  const { data: list } = await supabase.auth.mfa.listFactors();
  if ((list?.totp?.length ?? 0) > 0) return { error: "التطبيق مربوط خلاص. اكتب الكود" };
  // محاولة ربط قديمة ما كملتش: نشيلها ونبدأ من جديد
  for (const f of list?.all ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "iTruckz" });
  if (error || !data) return { error: "ما قدرنا نجهّز الربط. جرّب مرة ثانية" };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** كود الـ 6 أرقام من التطبيق ← الجلسة تبقى aal2 */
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
  if (error) return { error: tooMany(error.message, error.status) ? "محاولات كثيرة. انتظر شوي وجرّب مرة ثانية" : "الكود غلط أو انتهى. جرّب الكود الجديد" };
  refresh();
  return { ok: true };
}
