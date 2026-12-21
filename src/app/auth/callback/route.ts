import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { landing } from "@/lib/session";
import { publicOrigin } from "@/lib/host";

// المالك يدوس على زرار الدخول في الإيميل ← Supabase يرجّعه هنا بـ ?code= ← نفتح الجلسة ونوديه لعربته
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const origin = publicOrigin(request.headers);
  const to = (path: string) => NextResponse.redirect(new URL(path, origin));

  if (!code) return to("/login?error=link");
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return to("/login?error=link");

  return to((await landing(url.searchParams.get("next"))) ?? "/login?error=link");
}
