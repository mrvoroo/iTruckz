import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/kit";
import { notFound, redirect } from "next/navigation";
import { TruckHeader } from "@/components/truck/truck-header";
import { Unplug } from "lucide-react";
import { Notice } from "@/components/kit";
import { OrdersNav } from "@/components/orders/orders-nav";
import { KitchenBoard, type KitchenOrder } from "@/components/orders/kitchen-board";
import { SubscriptionEnded } from "@/components/truck/subscription-ended";
import { toItem } from "@/components/orders/order-lines";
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
        .select("id, number, status, created_at, device_created_at, car_type, car_color, note, edited_at, order_items(id, name, qty, sugar, note, added_at, order_item_options(name, is_default, n)), order_removals(name, options, qty, at)")
        .eq("truck_id", truck.id)
        .in("status", ["new", "preparing", "ready"])
        .eq("business_day", businessDay(m))
        .order("created_at")
    : { data: [] };
  const { data: products } = await supabase.from("products").select("id, name, sold_out_on").eq("active", true).order("sort").order("name");
  const orders: KitchenOrder[] = (rows ?? []).map((o) => ({
    id: o.id, number: o.number ?? 0, status: o.status as KitchenOrder["status"], createdAt: o.created_at,
    carType: o.car_type, carColor: o.car_color, note: o.note,
    // اتعمل بدون نت واترفع بعد أكتر من دقيقة
    offline: Boolean(o.device_created_at) && new Date(o.created_at).getTime() - new Date(o.device_created_at!).getTime() > 60_000,
    editedAt: o.edited_at, items: (o.order_items ?? []).map(toItem).sort((a, b) => Number(a.added) - Number(b.added)),
    removed: [...(o.order_removals ?? [])].sort((a, b) => a.at.localeCompare(b.at)),
  }));

  return (
    <div className="dark min-h-dvh bg-background text-foreground">
      <TruckHeader help="kitchen" name={m.tenant.name} home={base || "/"} wide />
      <main className="mx-auto grid max-w-7xl gap-4 p-4 sm:p-5">
        <h1 className="sr-only">المطبخ</h1>
        <div className="mx-auto w-full max-w-xl"><OrdersNav base={base} active="kitchen" role={m.role} truckName={truck?.name} /></div>
        {!canSell(m.tenant) ? (
          <SubscriptionEnded status={m.tenant.status} />
        ) : !truck ? (
          <Notice tone="warn" icon={Unplug} role="alert">حسابك غير مربوط بعربة. كلّم صاحب العربة يربطك.</Notice>
        ) : (
          <KitchenBoard slug={slug} tenantId={m.tenant.id} orders={orders} products={(products ?? []).map((p) => ({ id: p.id, name: p.name, soldOut: p.sold_out_on === businessDay(m) }))} />
        )}
      </main>
    </div>
  );
}

export default function KitchenPage(props: PageProps<"/t/[slug]/kitchen">) {
  return (
    <Suspense fallback={<PageSkeleton dark width="max-w-6xl" />}>
      <Kitchen params={props.params} />
    </Suspense>
  );
}
