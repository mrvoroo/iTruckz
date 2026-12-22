import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { resolveHost, internalPath, isInternalPath, isShared, cookieDomain, platformAccess, publicOrigin } from "@/lib/host";
import { contentSecurityPolicy } from "@/lib/csp";
import { ROOT_DOMAIN, SUPABASE_URL, SUPABASE_ANON_KEY, supabaseConfigured } from "@/lib/env";

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy({
    nonce, supabaseUrl: SUPABASE_URL, rootDomain: ROOT_DOMAIN, dev: process.env.NODE_ENV === "development",
    https: publicOrigin(request.headers).startsWith("https:"),
  });
  request.headers.set("content-security-policy", csp); // Next بيقرا الـ nonce من هنا ويحطه على سكربتاته
  const response = await route(request);
  response.headers.set("content-security-policy", csp);
  return response;
}

async function route(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const forward = { request: { headers: request.headers } };
  const target = resolveHost(request.headers.get("host"), ROOT_DOMAIN);

  const notFound = () => NextResponse.rewrite(new URL("/404", request.url), { status: 404, ...forward });

  // لوحة المطوّر: /platform، ومقفولة على روابط العربات. الحماية نفسها في platformGate والداتابيز
  const access = platformAccess(target, pathname);
  if (access === "blocked") return notFound();
  const platform = access === "open";
  // app.itruckz.com: اللوحة والدخول والشروط بس، وأي حاجة تانية مش موجودة
  if (target.kind === "platform" && pathname === "/") {
    return NextResponse.redirect(new URL("/platform", publicOrigin(request.headers)));
  }
  if (!platform && target.kind === "platform" && !isShared(pathname) && !pathname.startsWith("/auth")) return notFound();

  // ما ينفع أحد يفتح /t/عربة-ثانية من رابط عربة أو من صفحة البيع
  if (!platform && target.kind !== "passthrough" && isInternalPath(pathname)) return notFound();

  const to = internalPath(target, pathname);
  const response = to
    ? NextResponse.rewrite(new URL(to + request.nextUrl.search, request.url), forward)
    : NextResponse.next(forward);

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
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|sw.js|api/health|api/einvoice).*)"],
};
