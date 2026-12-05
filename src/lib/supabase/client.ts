"use client";
import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_URL, SUPABASE_ANON_KEY, ROOT_DOMAIN } from "@/lib/env";
import { cookieDomain } from "@/lib/host";

let client: ReturnType<typeof createBrowserClient> | null = null;

// عميل المتصفح (للتحديث اللحظي بس). نفس جلسة السيرفر من الكوكيز.
export function supabaseBrowser() {
  if (client) return client;
  const domain = typeof window !== "undefined" ? cookieDomain(window.location.host, ROOT_DOMAIN) : undefined;
  client = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY, { cookieOptions: domain ? { domain } : undefined });
  return client;
}
