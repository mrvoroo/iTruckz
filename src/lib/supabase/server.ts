import "server-only";
import { cookies, headers } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_URL, SUPABASE_ANON_KEY, ROOT_DOMAIN } from "@/lib/env";
import { cookieDomain } from "@/lib/host";

// عميل Supabase بصلاحية المستخدم الحالي (RLS شغّالة)
export async function supabaseServer() {
  const store = await cookies();
  const domain = cookieDomain((await headers()).get("host"), ROOT_DOMAIN);
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookieOptions: domain ? { domain } : undefined,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // من Server Component ما نقدر نكتب كوكيز — الـ proxy يحدّث الجلسة
        }
      },
    },
  });
}
