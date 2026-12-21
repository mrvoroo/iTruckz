import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { resolveHost, internalPath, isInternalPath, isShared, cookieDomain, platformRewrite } from "@/lib/host";
import { ROOT_DOMAIN, SUPABASE_URL, SUPABASE_ANON_KEY, supabaseConfigured } from "@/lib/env";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const target = resolveHost(request.headers.get("host"), ROOT_DOMAIN);

  const notFound = () => NextResponse.rewrite(new URL("/404", request.url), { status: 404 });

  // لوحة المطوّر: من الرابط السري بس (PLATFORM_PATH). /platform نفسها مقفولة على كل الدومينات
  const platform = target.kind === "tenant" ? null : platformRewrite(pathname, process.env.PLATFORM_PATH);
  if (!platform && (pathname === "/platform" || pathname.startsWith("/platform/"))) return notFound();
  // app.itruckz.com: الدخول والشروط بس، وأي حاجة تانية مش موجودة
  if (!platform && target.kind === "platform" && !isShared(pathname) && !pathname.startsWith("/auth")) return notFound();

  // ما ينفع أحد يفتح /t/عربة-ثانية من رابط عربة أو من صفحة البيع
  if (!platform && target.kind !== "passthrough" && isInternalPath(pathname)) return notFound();

  const to = platform ?? internalPath(target, pathname);
  const response = to
    ? NextResponse.rewrite(new URL(to + request.nextUrl.search, request.url))
    : NextResponse.next();

  // تحديث جلسة الدخول (Supabase) مع كل طلب
  if (supabaseConfigured) {
    const domain = cookieDomain(request.headers.get("host"), ROOT_DOMAIN);
    const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      cookieOptions: domain ? { domain } : undefined,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => list.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
      },
    });
    await supabase.auth.getClaims();
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|sw.js|api/health).*)"],
};
