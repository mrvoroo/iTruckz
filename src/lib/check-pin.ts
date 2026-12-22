import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { supabaseAdmin, staffPepper } from "@/lib/supabase/admin";
import { currentDevice } from "@/lib/device";
import { isValidPin, staffPassword } from "@/lib/pin";
import { pinAttempt } from "@/lib/limits";

/**
 * يتأكد من رمز مدير على جهاز العربة من غير ما يغيّر مين داخل (تسليم الكاش).
 * نفس عدّاد المحاولات بتاع الدخول: 5 غلط = قفل 15 دقيقة.
 */
export async function checkPin(tenantId: string, membershipId: string, pin: string): Promise<{ error?: string }> {
  if (!isValidPin(pin)) return { error: "الرمز 4 أرقام" };
  const device = await currentDevice();
  if (!device || device.tenantId !== tenantId) return { error: "الجهاز هذا ما هو مربوط بالعربة" };

  const admin = supabaseAdmin();
  const { data: mem } = await admin.from("memberships").select("id, user_id").eq("id", membershipId).eq("tenant_id", tenantId).eq("active", true).eq("role", "admin").maybeSingle();
  if (!mem) return { error: "المستلم لازم يكون مدير شغّال" };
  const { data: locked } = await admin.rpc("pin_locked_until", { p_membership: mem.id, p_device: device.id });
  if (locked) return { error: "محاولات كثيرة غلط. انتظر ربع ساعة" };

  const tries = await pinAttempt(device.id);
  if (tries.lockedUntil) return { error: "محاولات كثيرة غلط. انتظر ربع ساعة" };

  const { data: u } = await admin.auth.admin.getUserById(mem.user_id);
  if (!u.user?.email) return { error: "ما قدرنا نتأكد من الرمز. جرّب مرة ثانية." };
  // عميل لحاله: ما يلمس كوكيز الموظف الداخل
  const once = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await once.auth.signInWithPassword({ email: u.user.email, password: staffPassword(staffPepper(), mem.user_id, pin) });
  if (!error) await Promise.all([once.auth.signOut({ scope: "local" }), tries.giveBack()]);
  const { data: lockAfter } = await admin.rpc("register_pin_result", { p_membership: mem.id, p_device: device.id, p_ok: !error });
  if (error) return { error: lockAfter ? "محاولات كثيرة غلط. انقفل ربع ساعة" : "الرمز غلط" };
  return {};
}
