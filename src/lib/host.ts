// يحدد من رابط الطلب: صفحة البيع، لوحة المنصة، أو عربة معيّنة.
//   itruckz.com / www.itruckz.com  → صفحة البيع
//   app.itruckz.com                → لوحة السوبر أدمن
//   karak.itruckz.com              → نظام العربة karak
// أي دومين ثاني (روابط التجربة على Railway أو localhost بدون sub) → بدون إعادة توجيه، والمسارات /t/slug تشتغل مباشرة.

export type HostTarget =
  | { kind: "marketing" }
  | { kind: "platform" }
  | { kind: "tenant"; slug: string }
  | { kind: "passthrough" };

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;

export function resolveHost(rawHost: string | null | undefined, rootDomain: string): HostTarget {
  const host = (rawHost ?? "").toLowerCase().split(":")[0].replace(/\.$/, "");
  const root = rootDomain.toLowerCase().split(":")[0];
  if (!host || !root) return { kind: "passthrough" };
  if (host === root || host === `www.${root}`) return { kind: "marketing" };
  if (!host.endsWith(`.${root}`)) return { kind: "passthrough" };
  const sub = host.slice(0, -(root.length + 1));
  if (sub === "app") return { kind: "platform" };
  if (sub.includes(".") || !SLUG.test(sub)) return { kind: "passthrough" };
  return { kind: "tenant", slug: sub };
}

// صفحات الدخول والتسجيل والشروط مشتركة: تنفتح من صفحة البيع ومن app بنفس المسار
const SHARED_PATHS = ["/login", "/signup", "/terms", "/privacy"];
export const isShared = (p: string) => SHARED_PATHS.some((s) => p === s || p.startsWith(`${s}/`));

/** المسار الداخلي اللي نعيد التوجيه له */
export function internalPath(target: HostTarget, pathname: string): string | null {
  // رجوع الدخول من الإيميل يشتغل على أي دومين (صفحة البيع، app، أو رابط العربة)
  if (pathname === "/auth" || pathname.startsWith("/auth/")) return null;
  const p = pathname === "/" ? "" : pathname;
  if (target.kind === "tenant") return `/t/${target.slug}${p}`;
  return null; // app.itruckz.com: الصفحات المشتركة ولوحة المطوّر (platformAccess)
}

const isPlatformPath = (p: string) => p === "/platform" || p.startsWith("/platform/");

/**
 * لوحة المطوّر على ‎/platform‎ من أي دومين إلا روابط العربات.
 * الحماية مش في الرابط: platformGate + دوال الداتابيز (مطوّر + كود تطبيق المصادقة).
 */
export function platformAccess(target: HostTarget, pathname: string): "open" | "blocked" | null {
  if (!isPlatformPath(pathname)) return null;
  return target.kind === "tenant" ? "blocked" : "open";
}

/** رابط اللوحة بعد الدخول. رابط العربة ما بيفتحش اللوحة، فنوديه على app */
export function platformHome(rawHost: string | null | undefined, rootDomain: string, protocol = "https"): string {
  return resolveHost(rawHost, rootDomain).kind === "tenant" ? `${protocol}://app.${rootDomain}/platform` : "/platform";
}

/** المستخدم يروح فين بعد الدخول. platform وtenant: روابط البيت (tenant = null لو ما عندوش عربة) */
export function afterLogin(u: { admin: boolean; platform: string; tenant: string | null; next?: string | null }): string {
  const next = safeNext(u.next);
  if (u.admin) return next ?? u.platform;
  if (!u.tenant) return "/signup";
  return next && !isPlatformPath(next.split(/[?#]/)[0]) ? next : u.tenant;
}

/**
 * دومين كوكي الجلسة: على itruckz.com نخليه ‎.itruckz.com عشان المالك يسجّل من صفحة البيع
 * ويكمل على رابط عربته بنفس الجلسة. على أي دومين ثاني (Railway، localhost) يبقى للدومين نفسه.
 */
export function cookieDomain(rawHost: string | null | undefined, rootDomain: string): string | undefined {
  const host = (rawHost ?? "").toLowerCase().split(":")[0];
  const root = rootDomain.toLowerCase().split(":")[0];
  if (!root.includes(".") || /^[\d.]+$/.test(root)) return undefined; // localhost أو IP
  if (host === root || host.endsWith(`.${root}`)) return `.${root}`;
  return undefined;
}

/** بداية روابط العربة: "" على رابطها الخاص (slug.itruckz.com)، و"/t/slug" على أي دومين ثاني */
export function tenantBase(rawHost: string | null | undefined, rootDomain: string, slug: string): string {
  const t = resolveHost(rawHost, rootDomain);
  return t.kind === "tenant" && t.slug === slug ? "" : `/t/${slug}`;
}

/** رابط العربة الكامل بعد التسجيل أو الدخول من صفحة البيع */
export function tenantHome(rawHost: string | null | undefined, rootDomain: string, slug: string, protocol = "https"): string {
  const t = resolveHost(rawHost, rootDomain);
  if (t.kind === "marketing" || t.kind === "platform" || t.kind === "tenant") {
    return t.kind === "tenant" && t.slug === slug ? "/" : `${protocol}://${slug}.${rootDomain}/`;
  }
  return `/t/${slug}`;
}

/** المسارات الداخلية ما تنفتح مباشرة من صفحة البيع أو العربة (عشان عربة ما تفتح مسار عربة ثانية) */
export function isInternalPath(pathname: string): boolean {
  return pathname === "/t" || pathname.startsWith("/t/") || isPlatformPath(pathname);
}

/** مسار داخلي آمن بعد الدخول (ما نسمح بروابط خارجية مثل //evil.com) */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  return next;
}

/**
 * أصل الموقع الحقيقي (https://الدومين) من الهيدرز. ورا Railway السيرفر شايف نفسه على 0.0.0.0:8080،
 * فما ينفع نعتمد على request.url في التحويلات.
 */
export function publicOrigin(h: { get(name: string): string | null }): string {
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000").split(",")[0].trim();
  const proto = (h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")).split(",")[0].trim();
  return `${proto}://${host}`;
}
