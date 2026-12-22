import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { TruckHeader } from "@/components/truck/truck-header";
import { OrdersNav } from "@/components/orders/orders-nav";
import { OrdersList, type OrderCard } from "@/components/orders/orders-list";
import { LiveAlerts } from "@/components/orders/live-alerts";
import { OfflineBar } from "@/components/orders/offline-bar";
import { supabaseServer } from "@/lib/supabase/server";
import { loadMenu } from "@/lib/menu-data";
import { discountRules } from "@/lib/discount-rules";
import { toItem } from "@/components/orders/order-lines";
import { currentMember, baseFor, isManager, today as businessDay } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "الطلبات" };

/** كم طريقة دفع باقية على الطلب (بعد أي تصحيح) */
function methodsOf(rows: { method: string; amount: number }[]): number {
  const net = new Map<string, number>();
  for (const p of rows) net.set(p.method, (net.get(p.method) ?? 0) + Math.round(p.amount * 100));
  return [...net.values()].filter((h) => h > 0).length;
}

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
  const [{ data: rows }, { data: banks }, { data: phones }, menu, rules] = await Promise.all([
    supabase
      .from("orders")
      .select("id, truck_id, number, status, payment_status, payment_method, total, created_at, car_type, car_color, plate, cancel_reason, refund_reason, subtotal, discount_amount, preparing_at, ready_at, order_items(id, name, qty, unit_price, sugar, note, added_at, order_item_options(name, is_default, n)), order_removals(name, options, qty, at), order_discounts(reason), payments(method, amount)")
      .eq("business_day", today)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("bank_accounts").select("id, label, is_default").order("label"),
    m.role === "kitchen" ? Promise.resolve({ data: null }) : supabase.rpc("active_phones", { p_tenant: m.tenant.id }), // جوال الطلبات الشغّالة بس
    loadMenu(today),
    discountRules(m),
  ]);
  const orders: OrderCard[] = (rows ?? []).map((o) => ({
    id: o.id, truckId: o.truck_id, refundReason: o.refund_reason, phone: ((phones ?? {}) as Record<string, string>)[o.id] ?? null, number: o.number ?? 0, status: o.status, paymentStatus: o.payment_status, paymentMethod: o.payment_method, total: Number(o.total),
    createdAt: o.created_at, carType: o.car_type, carColor: o.car_color, plate: o.plate, cancelReason: o.cancel_reason,
    subtotal: Number(o.subtotal), discount: Number(o.discount_amount), discountReason: [o.order_discounts].flat()[0]?.reason ?? null,
    prepared: Boolean(o.preparing_at || o.ready_at) || ["preparing", "ready"].includes(o.status),
    split: methodsOf(o.payments ?? []) > 1,
    items: (o.order_items ?? []).map(toItem).sort((a, b) => Number(a.added) - Number(b.added)),
    removed: [...(o.order_removals ?? [])].sort((a, b) => a.at.localeCompare(b.at)),
  }));

  return (
    <>
      <TruckHeader help="orders" name={m.tenant.name} home={base || "/"} />
      <main className="mx-auto grid max-w-xl grid-cols-1 gap-4 p-5 md:max-w-6xl">
        <h1 className="sr-only">الطلبات</h1>
        <div className="mx-auto w-full max-w-xl"><OrdersNav base={base} active="orders" role={m.role} /></div>
        <OfflineBar slug={slug} />
        <LiveAlerts tenantId={m.tenant.id} role={m.role} initial={orders.map((o) => ({ id: o.id, status: o.status, paymentStatus: o.paymentStatus }))} />
        <OrdersList slug={slug} base={base} orders={orders} canUnpay={isManager(m.role)} menu={menu} rules={rules}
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
