import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { LogOut, ShieldCheck } from "lucide-react";
import { PlatformDashboard, type Overview } from "@/components/platform/platform-dashboard";
import { SignOutButton } from "@/components/truck/sign-out-button";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseConfigured, ROOT_DOMAIN } from "@/lib/env";
import { requestHost } from "@/lib/session";
import { requestTime } from "@/lib/subscription";

export const metadata: Metadata = { title: "لوحة المنصة", robots: { index: false, follow: false } };

// لوحة السوبر أدمن (app.itruckz.com): كل العملاء، حالة الاشتراك، الدخل، والتفعيل اليدوي
async function Platform() {
  await connection(); // بيانات المستخدم: دايماً وقت الطلب
  if (!supabaseConfigured) return <p className="p-5 text-ink-3">الداتابيز لسه ما انربطت (متغيرات Supabase).</p>;
  const supabase = await supabaseServer();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) redirect("/login");
  const { data: admin } = await supabase.rpc("am_platform_admin");
  if (!admin) {
    return (
      <main className="mx-auto grid max-w-md gap-3 p-8 text-center">
        <LogOut className="mx-auto size-10 text-ink-3" />
        <h1 className="font-display text-xl font-bold">الصفحة دي للإدارة بس</h1>
        <p className="text-ink-3">الحساب ده مش مسجّل كمسؤول عن المنصة.</p>
      </main>
    );
  }
  const { data, error } = await supabase.rpc("platform_overview");
  const host = (await requestHost()) ?? "";
  const proto = host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https";
  const onRoot = host.split(":")[0].endsWith(ROOT_DOMAIN.split(":")[0]) && ROOT_DOMAIN.includes(".");

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-2.5 px-5">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 text-white"><ShieldCheck className="size-4.5" /></span>
          <span className="font-display text-lg font-bold">لوحة المنصة</span>
          <div className="ms-auto"><SignOutButton /></div>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl gap-5 p-5">
        {error || !data ? (
          <p className="rounded-2xl bg-bad-bg p-4 font-semibold text-bad">ما قدرناش نجيب البيانات.</p>
        ) : (
          <PlatformDashboard data={data as Overview} now={requestTime()}
            tenantUrl={onRoot ? `${proto}://{slug}.${ROOT_DOMAIN}` : "/t/{slug}"} />
        )}
      </main>
    </>
  );
}

export default function PlatformPage() {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Platform />
    </Suspense>
  );
}
