import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, homeFor } from "@/lib/session";
import { safeNext, publicOrigin } from "@/lib/host";

// المالك يدوس على زرار الدخول في الإيميل ← Supabase يرجّعه هنا بـ ?code= ← نفتح الجلسة ونوديه لعربته
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  const origin = publicOrigin(request.headers);
  const to = (path: string) => NextResponse.redirect(new URL(path, origin));

  if (!code) return to("/login?error=link");
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return to("/login?error=link");

  if (next) return to(next); // مثلاً لوحة المطوّر أو صفحة معيّنة في العربة
  const me = await currentMember();
  if (!me?.member) return to("/signup");
  return to(next ?? (await homeFor(me.member.tenant.slug)));
}
