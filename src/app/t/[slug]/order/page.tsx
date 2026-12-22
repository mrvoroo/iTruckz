import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { TruckHeader } from "@/components/truck/truck-header";
import { OrdersNav } from "@/components/orders/orders-nav";
import { OrderScreen } from "@/components/orders/order-screen";
import { LiveAlerts } from "@/components/orders/live-alerts";
import { OfflineBar } from "@/components/orders/offline-bar";
import { SubscriptionEnded } from "@/components/truck/subscription-ended";
import { supabaseServer } from "@/lib/supabase/server";
import { loadMenu } from "@/lib/menu-data";
import { discountRules } from "@/lib/discount-rules";
import { currentMember, baseFor, canSell, workingTruck, today as businessDay } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "طلب جديد" };

async function NewOrder({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  const m = me?.member;
  if (!m || m.tenant.slug !== slug) redirect(base || "/");
  if (m.role === "kitchen") redirect(`${base}/kitchen`);

  const truck = await workingTruck(m);
  const supabase = await supabaseServer();
  // قبل ما نقرا المنيو: السيرفر بيحاسب بالسعر اللي كان ساري في اللحظة دي
  const menuAt = new Date().toISOString();
  const [menu, rules, { data: banks }, { data: today }] = await Promise.all([
    loadMenu(businessDay(m)),
    discountRules(m),
    supabase.from("bank_accounts").select("id, label, is_default").order("label"),
    supabase.from("orders").select("id, status, payment_status").eq("business_day", businessDay(m)),
  ]);

  return (
    <>
      <TruckHeader help="order" name={m.tenant.name} home={base || "/"} />
      <main className="mx-auto grid max-w-xl grid-cols-1 gap-4 p-5 md:max-w-6xl">
        <h1 className="sr-only">طلب جديد</h1>
        <div className="mx-auto w-full max-w-xl"><OrdersNav base={base} active="order" role={m.role} truckName={truck?.name} /></div>
        <OfflineBar slug={slug} />
        <LiveAlerts tenantId={m.tenant.id} role={m.role} initial={(today ?? []).map((o) => ({ id: o.id, status: o.status, paymentStatus: o.payment_status }))} />
        {!canSell(m.tenant) ? (
          <SubscriptionEnded status={m.tenant.status} />
        ) : !truck ? (
          <p className="rounded-2xl bg-warn-bg p-4 font-semibold text-warn">حسابك غير مربوط بعربة. كلّم صاحب العربة يربطك.</p>
        ) : (
          <OrderScreen slug={slug} truckId={truck.id} menuAt={menuAt} categories={menu.categories} products={menu.products} rules={rules}
            banks={(banks ?? []).map((b) => ({ id: b.id, label: b.label, isDefault: b.is_default }))} />
        )}
      </main>
    </>
  );
}

export default function OrderPage(props: PageProps<"/t/[slug]/order">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <NewOrder params={props.params} />
    </Suspense>
  );
}
