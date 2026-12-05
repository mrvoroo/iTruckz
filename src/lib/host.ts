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

/** المسار الداخلي اللي نعيد التوجيه له */
export function internalPath(target: HostTarget, pathname: string): string | null {
  const p = pathname === "/" ? "" : pathname;
  if (target.kind === "tenant") return `/t/${target.slug}${p}`;
  if (target.kind === "platform") return `/platform${p}`;
  return null;
}

/** المسارات الداخلية ما تنفتح مباشرة من صفحة البيع أو العربة (عشان عربة ما تفتح مسار عربة ثانية) */
export function isInternalPath(pathname: string): boolean {
  return pathname === "/t" || pathname.startsWith("/t/") || pathname === "/platform" || pathname.startsWith("/platform/");
}
