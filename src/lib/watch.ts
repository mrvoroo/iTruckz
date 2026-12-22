import "server-only";
import { SUPABASE_URL } from "@/lib/env";
import { dbReport, tokenUser, type Report } from "@/lib/error-shape";

const VERSION = (process.env.RAILWAY_GIT_COMMIT_SHA ?? "").slice(0, 7).toLowerCase() || "dev";

/** يسجّل الخطأ في app_errors وفي سجل السيرفر. عمره ما يرمي خطأ ولا يأخّر الشاشة */
export function reportError(r: Report): void {
  console.error(JSON.stringify({ event: "app_error", code: r.code, screen: r.screen, version: VERSION }));
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !key) return;
  // fetch مباشر مش supabaseAdmin: عشان فشل التسجيل ما يسجّلش نفسه ويلف
  void fetch(`${SUPABASE_URL}/rest/v1/rpc/log_app_error`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ p_code: r.code, p_screen: r.screen, p_version: VERSION, p_user: r.user ?? null, p_tenant: r.tenant ?? null, p_slug: r.slug ?? null }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}

/** fetch لعملاء Supabase على السيرفر: أي رد فاشل مش متوقع بيتسجل، من غير ما كل شاشة تفتكر تسجّل */
export const watchedFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  if (res.status >= 400) {
    const report = dbReport(input instanceof Request ? input.url : String(input), res.status, await res.clone().text().catch(() => ""));
    if (report) reportError({ ...report, user: tokenUser(new Headers(init?.headers).get("authorization")), tenant: bodyTenant(init?.body) });
  }
  return res;
};

function bodyTenant(body: unknown): string | undefined {
  return typeof body === "string" ? body.match(/"p_tenant":"([0-9a-f-]{36})"/)?.[1] : undefined;
}
