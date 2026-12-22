import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageSkeleton } from "@/components/kit";
import { Help } from "@/components/help/help";
import { OrderScreen } from "@/components/orders/order-screen";
import { supabaseServer } from "@/lib/supabase/server";
import { loadMenu } from "@/lib/menu-data";
import { currentMember, baseFor, workingTruck, today as businessDay } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "تدريب" };

// تدريب: نفس شاشة الطلب بمنيو العربة. بعد ما الصفحة تفتح مفيش أي نداء للسيرفر ولا سطر في طابور الجهاز (e2e/first-use.spec.mjs بيثبت ده)،
// عشان كده مفيش هنا TruckHeader ولا OfflineBar ولا LiveAlerts
async function Train({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const m = (await currentMember())?.member;
  if (!m || m.tenant.slug !== slug) redirect(base || "/");
  if (m.role === "kitchen") redirect(`${base}/kitchen`);

  const [menu, truck, { data: banks }] = await Promise.all([
    loadMenu(businessDay(m)),
    workingTruck(m),
    (await supabaseServer()).from("bank_accounts").select("id, label, is_default").order("label"),
  ]);
  return (
    <>
      <header className="sticky top-0 z-30 bg-saffron-400 text-saffron-900 shadow-lg shadow-saffron-900/10">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-2 px-4 py-2">
          <GraduationCap aria-hidden className="size-7 shrink-0" />
          <h1 className="min-w-0 flex-1 leading-tight"><b className="block font-display text-lg font-bold">تدريب، ما ينحسب</b><span className="text-sm font-semibold">ما يوصل المطبخ ولا التقارير</span></h1>
          <Help topic="train" className="text-saffron-900 hover:bg-saffron-300" />
          <Button asChild className="bg-saffron-900 px-4 text-white hover:bg-saffron-900/90">
            {/* رابط عادي: Link بيجهّز الصفحة من السيرفر لوحده */}
            <a href={m.role === "runner" ? `${base}/order` : base || "/"} aria-label="اطلع من التدريب">اطلع</a>
          </Button>
        </div>
      </header>
      <main className="mx-auto grid max-w-xl grid-cols-1 gap-4 p-5 md:max-w-6xl">
        <OrderScreen training slug={slug} truckId={truck?.id ?? ""} menuAt="" categories={menu.categories} products={menu.products.map((p) => ({ ...p, soldOut: false }))}
          rules={{ limit: 100, manager: true, approvers: [] }} banks={(banks ?? []).map((b) => ({ id: b.id, label: b.label, isDefault: b.is_default }))} />
      </main>
    </>
  );
}

export default function TrainPage(props: PageProps<"/t/[slug]/train">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Train params={props.params} />
    </Suspense>
  );
}
