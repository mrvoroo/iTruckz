/**
 * سياسة المتصفح: سكربتات الموقع نفسه بس، والاتصال بالموقع وSupabase بس.
 * الـ nonce بيتغير مع كل فتحة، فسكربت مزروع في الصفحة (اسم منتج أو ملاحظة) ما يشتغلش.
 *
 * SHELL_SCRIPT: السطر الوحيد اللي React بيكتبه جوه هيكل الصفحة الجاهز وقت البناء، من غير nonce:
 *   requestAnimationFrame(function(){$RT=performance.now()});
 * لو اتغير مع تحديث React، اختبارات الشاشات (e2e) بتقع بـ «مخالفة CSP».
 */
const SHELL_SCRIPT = "'sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs='";

export function contentSecurityPolicy({ nonce, supabaseUrl, rootDomain, https, dev }: { nonce: string; supabaseUrl: string; rootDomain: string; https: boolean; dev: boolean }): string {
  const api = supabaseUrl ? new URL(supabaseUrl).origin : "";
  const root = rootDomain.split(":")[0];
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${SHELL_SCRIPT}${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'", // style={{…}} في React: ألوان وأطوال الرسوم
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${api} ${api.replace(/^http/, "ws")}${dev ? " ws:" : ""}`.trimEnd(),
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    `form-action 'self'${root.includes(".") ? ` https://${root} https://*.${root}` : ""}`, // بعد التسجيل بننقله لدومين عربته
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
