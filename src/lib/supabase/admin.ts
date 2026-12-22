import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/env";
import { watchedFetch } from "@/lib/watch";

// صلاحية كاملة (تتخطى RLS). للسيرفر فقط، وفي أضيق نطاق:
// إنشاء حسابات الموظفين، دخول الـ PIN، وقراءة الجهاز المربوط.
export function supabaseAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY غير موجود");
  return createClient(SUPABASE_URL, key, { global: { fetch: watchedFetch }, auth: { persistSession: false, autoRefreshToken: false } });
}

export function staffPepper(): string {
  const pepper = process.env.STAFF_PIN_PEPPER ?? "";
  if (pepper.length < 32) throw new Error("STAFF_PIN_PEPPER لازم يكون 32 حرف على الأقل");
  return pepper;
}
