import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { TruckHeader } from "@/components/truck/truck-header";
import { OrdersNav } from "@/components/orders/orders-nav";
import { OrderScreen, type MenuProduct } from "@/components/orders/order-screen";
import { LiveAlerts } from "@/components/orders/live-alerts";
import { OfflineBar } from "@/components/orders/offline-bar";
import { SubscriptionEnded } from "@/components/truck/subscription-ended";
import { supabaseServer } from "@/lib/supabase/server";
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
  const [{ data: cats }, { data: rows }, { data: banks }, { data: today }] = await Promise.all([
    supabase.from("categories").select("id, name").order("sort").order("name"),
    supabase.from("products").select("id, name, price, has_sugar, category_id").eq("active", true).order("sort").order("name"),
    supabase.from("bank_accounts").select("id, label, is_default").order("label"),
    supabase.from("orders").select("id, status, payment_status").eq("business_day", businessDay(m)),
  ]);
  const products: MenuProduct[] = (rows ?? []).map((p) => ({ id: p.id, name: p.name, price: Number(p.price), hasSugar: p.has_sugar, categoryId: p.category_id }));
  const usedCats = (cats ?? []).filter((c) => products.some((p) => p.categoryId === c.id));

  return (
    <>
      <TruckHeader name={m.tenant.name} home={base || "/"} />
      <main className="mx-auto grid max-w-xl gap-4 p-5">
        <OrdersNav base={base} active="order" role={m.role} truckName={truck?.name} />
        <OfflineBar slug={slug} />
        <LiveAlerts tenantId={m.tenant.id} role={m.role} initial={(today ?? []).map((o) => ({ id: o.id, status: o.status, paymentStatus: o.payment_status }))} />
        {!canSell(m.tenant) ? (
          <SubscriptionEnded status={m.tenant.status} />
        ) : !truck ? (
          <p className="rounded-2xl bg-warn-bg p-4 font-semibold text-warn">إنت مش مربوط بعربة. كلّم صاحب العربة.</p>
        ) : (
          <OrderScreen slug={slug} truckId={truck.id} menuAt={menuAt} categories={usedCats} products={products}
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
