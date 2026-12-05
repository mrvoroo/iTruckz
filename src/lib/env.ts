// المتغيرات العامة (تنشاف في المتصفح). المفاتيح السرية ما تنحط هنا أبداً.
// ROOT_DOMAIN يتقرا وقت التشغيل (للـ proxy)، وNEXT_PUBLIC_ROOT_DOMAIN وقت البناء (للمتصفح)
export const ROOT_DOMAIN = process.env.ROOT_DOMAIN ?? process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "localhost:3000";
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
