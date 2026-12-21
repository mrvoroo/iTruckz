import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { TruckHeader } from "@/components/truck/truck-header";
import { OrdersNav } from "@/components/orders/orders-nav";
import { KitchenBoard, type KitchenOrder } from "@/components/orders/kitchen-board";
import { SubscriptionEnded } from "@/components/truck/subscription-ended";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, canSell, workingTruck, today as businessDay } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "المطبخ" };

async function Kitchen({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  const m = me?.member;
  if (!m || m.tenant.slug !== slug) redirect(base || "/");
  if (m.role === "runner") redirect(`${base}/orders`);

  const truck = await workingTruck(m);
  const supabase = await supabaseServer();
  const { data: rows } = truck
    ? await supabase
        .from("orders")
        .select("id, number, status, created_at, device_created_at, car_type, car_color, note, order_items(name, qty, sugar, note)")
        .eq("truck_id", truck.id)
        .in("status", ["new", "preparing", "ready"])
        .eq("business_day", businessDay(m))
        .order("created_at")
    : { data: [] };
  const orders: KitchenOrder[] = (rows ?? []).map((o) => ({
    id: o.id, number: o.number ?? 0, status: o.status as KitchenOrder["status"], createdAt: o.created_at,
    carType: o.car_type, carColor: o.car_color, note: o.note,
    // اتعمل بدون نت واترفع بعد أكتر من دقيقة
    offline: Boolean(o.device_created_at) && new Date(o.created_at).getTime() - new Date(o.device_created_at!).getTime() > 60_000,
    items: (o.order_items ?? []).map((i) => ({ name: i.name, qty: i.qty, sugar: i.sugar, note: i.note })),
  }));

  return (
    <>
      <TruckHeader name={m.tenant.name} home={base || "/"} />
      <main className="mx-auto grid max-w-6xl gap-4 p-5">
        <div className="mx-auto w-full max-w-xl"><OrdersNav base={base} active="kitchen" role={m.role} truckName={truck?.name} /></div>
        {!canSell(m.tenant) ? (
          <SubscriptionEnded status={m.tenant.status} />
        ) : !truck ? (
          <p className="rounded-2xl bg-warn-bg p-4 font-semibold text-warn">إنت مش مربوط بعربة. كلّم صاحب العربة.</p>
        ) : (
          <KitchenBoard slug={slug} tenantId={m.tenant.id} orders={orders} />
        )}
      </main>
    </>
  );
}

export default function KitchenPage(props: PageProps<"/t/[slug]/kitchen">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Kitchen params={props.params} />
    </Suspense>
  );
}
