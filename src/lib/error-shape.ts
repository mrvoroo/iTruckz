// شكل الخطأ اللي بيتسجل: كود ومكان بس. أي حاجة ممكن يكون فيها بيانات عميل بتترمي هنا، وقيود الجدول بترفضها كمان.
import { errorCode } from "./errors.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;

export const cleanCode = (raw: string): string => {
  const c = raw.toLowerCase().replace(/[^a-z0-9_.-]+/g, "_").slice(0, 60);
  return !c || /[0-9]{7}/.test(c) ? "unknown" : c;
};

/** مسار الصفحة من غير أرقام طلبات ولا اسم العربة */
export function cleanScreen(path: string): string {
  const parts = path.split(/[?#]/)[0].split("/").map((p, i, all) =>
    !p || p.startsWith("[") ? p : i === 2 && all[1] === "t" ? "[slug]" : UUID.test(p) || /[0-9]/.test(p) || !/^[a-z._-]{1,30}$/i.test(p) ? "[id]" : p.toLowerCase());
  return parts.join("/").slice(0, 80) || "/";
}

export type Report = { code: string; screen: string; user?: string; tenant?: string; slug?: string };

/**
 * رد فاشل من Supabase ← تقرير، أو null لو رفض متوقع (كود ليه كلام في errors.ts، أو جلسة انتهت).
 * نص الرسالة نفسه ما بيتسجلش: رسائل Postgres بيبقى فيها قيم (لوحة أو جوال).
 */
export function dbReport(url: string, status: number, body: string): Report | null {
  const path = new URL(url).pathname;
  const auth = path.startsWith("/auth/");
  if (status < 400 || status === 401 || (auth && status < 500 && status !== 429)) return null;
  let e: { code?: unknown; error_code?: unknown; message?: unknown } = {};
  try { e = JSON.parse(body) ?? {}; } catch { /* رد مش JSON: بوابة وقعت */ }
  const message = typeof e.message === "string" ? e.message : "";
  if (!auth && message && errorCode(message) && !/\s/.test(message)) return null;
  const code = [e.error_code, e.code].find((c): c is string => typeof c === "string" && c !== "" && c !== "P0001");
  const screen = path.replace(/^\/(rest|auth)\/v1\/(rpc\/)?/, (_, s) => (s === "auth" ? "auth/" : ""));
  return { code: cleanCode(code ?? (/^[a-z]+(_[a-z]+)+$/.test(message) ? message : `http_${status}`)), screen: cleanScreen(screen) };
}

/** صاحب الطلب من التوكن. من غير تحقق: بنسجل بيه مكان الخطأ بس */
export function tokenUser(authorization: string | null): string | undefined {
  try {
    const sub: unknown = JSON.parse(Buffer.from((authorization ?? "").split(".")[1] ?? "", "base64url").toString()).sub;
    return typeof sub === "string" && UUID.test(sub) ? sub : undefined;
  } catch {
    return undefined;
  }
}
