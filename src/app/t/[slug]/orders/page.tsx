import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { TruckHeader } from "@/components/truck/truck-header";
import { OrdersNav } from "@/components/orders/orders-nav";
import { OrdersList, type OrderCard } from "@/components/orders/orders-list";
import { LiveAlerts } from "@/components/orders/live-alerts";
import { OfflineBar } from "@/components/orders/offline-bar";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager, today as businessDay } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "الطلبات" };

async function Orders({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  const m = me?.member;
  if (!m || m.tenant.slug !== slug) redirect(base || "/");

  // طلبات النهارده (بتوقيت الرياض). RLS: الموظف يشوف عربته بس، والمدير كل العربات
  const today = businessDay(m);
  const supabase = await supabaseServer();
  const [{ data: rows }, { data: banks }, { data: phones }] = await Promise.all([
    supabase
      .from("orders")
      .select("id, truck_id, number, status, payment_status, payment_method, total, created_at, car_type, car_color, plate, cancel_reason, refund_reason, order_items(name, qty, sugar, note)")
      .eq("business_day", today)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("bank_accounts").select("id, label, is_default").order("label"),
    m.role === "kitchen" ? Promise.resolve({ data: null }) : supabase.rpc("active_phones", { p_tenant: m.tenant.id }), // جوال الطلبات الشغّالة بس
  ]);
  const orders: OrderCard[] = (rows ?? []).map((o) => ({
    id: o.id, truckId: o.truck_id, refundReason: o.refund_reason, phone: ((phones ?? {}) as Record<string, string>)[o.id] ?? null, number: o.number ?? 0, status: o.status, paymentStatus: o.payment_status, paymentMethod: o.payment_method, total: Number(o.total),
    createdAt: o.created_at, carType: o.car_type, carColor: o.car_color, plate: o.plate, cancelReason: o.cancel_reason,
    items: (o.order_items ?? []).map((i) => ({ name: i.name, qty: i.qty, sugar: i.sugar, note: i.note })),
  }));

  return (
    <>
      <TruckHeader name={m.tenant.name} home={base || "/"} />
      <main className="mx-auto grid max-w-xl gap-4 p-5">
        <OrdersNav base={base} active="orders" role={m.role} />
        <OfflineBar slug={slug} />
        <LiveAlerts tenantId={m.tenant.id} role={m.role} initial={orders.map((o) => ({ id: o.id, status: o.status, paymentStatus: o.paymentStatus }))} />
        <OrdersList slug={slug} base={base} orders={orders} canUnpay={isManager(m.role)}
          banks={(banks ?? []).map((b) => ({ id: b.id, label: b.label, isDefault: b.is_default }))} />
      </main>
    </>
  );
}

export default function OrdersPage(props: PageProps<"/t/[slug]/orders">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Orders params={props.params} />
    </Suspense>
  );
}
