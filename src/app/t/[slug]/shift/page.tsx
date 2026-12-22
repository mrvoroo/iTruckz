import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { Notice, PageSkeleton } from "@/components/kit";
import { TruckHeader } from "@/components/truck/truck-header";
import { OfflineBar } from "@/components/orders/offline-bar";
import { OrdersNav } from "@/components/orders/orders-nav";
import { ShiftPanel, type ShiftNumbers, type ClosedShift } from "@/components/accounts/shift-panel";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager, workingTruck } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "الوردية" };

async function Shift({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  const m = me?.member;
  if (!m || m.tenant.slug !== slug) redirect(base || "/");
  if (m.role === "kitchen") redirect(`${base}/kitchen`);

  const truck = await workingTruck(m);
  const supabase = await supabaseServer();
  const cols = "id, opened_at, closed_at, opened_by, closed_by, opening_gap, note";
  const [{ data: open }, { data: closed }, { data: people }] = truck
    ? await Promise.all([
        supabase.from("shifts").select(cols).eq("truck_id", truck.id).is("closed_at", null).maybeSingle(),
        supabase.from("shifts").select(cols).eq("truck_id", truck.id).not("closed_at", "is", null).order("closed_at", { ascending: false }).limit(5),
        supabase.from("memberships").select("id, user_id, display_name, role, active"),
      ])
    : [{ data: null }, { data: [] }, { data: [] }];
  // من الدالة مش من الملخص المحفوظ: المندوب ما يوصله الكاش المفروض قبل العدّ، واللي اترفع بعد التقفيل بيبان
  const [summaries, { data: numbers }, { data: moves }] = await Promise.all([
    Promise.all((closed ?? []).map((s) => supabase.rpc("shift_summary", { p_shift: s.id }))),
    open ? supabase.rpc("shift_summary", { p_shift: open.id }) : Promise.resolve({ data: null }),
    open ? supabase.from("cash_movements").select("id, kind, amount, category, note, by, received_by, at, reverses").eq("shift_id", open.id).order("at", { ascending: false }) : Promise.resolve({ data: [] }),
  ]);
  // البضاعة: الاسم وحجم الباكيت بس. الرصيد ما يوصل هذي الشاشة لأي أحد
  const [{ data: stock }, { data: lastCount }] = truck
    ? await Promise.all([
        supabase.from("stock_items").select("id, name, pack_size").eq("active", true).order("sort"),
        supabase.from("stock_counts").select("at").eq("truck_id", truck.id).order("at", { ascending: false }).limit(1),
      ])
    : [{ data: [] }, { data: [] }];
  const lastClosed = closed?.[0]?.closed_at;
  const name = (id: string | null) => people?.find((p) => p.user_id === id)?.display_name ?? "—";
  const undone = new Set((moves ?? []).map((x) => x.reverses).filter(Boolean));
  // المالك ما له رمز، فيسجل الاستلام من جواله
  const receivers = (people ?? []).filter((p) => p.role === "admin" && p.active).map((p) => ({ id: p.id, name: p.display_name }));

  return (
    <>
      <TruckHeader help="shift" name={m.tenant.name} home={base || "/"} />
      <main className="mx-auto grid max-w-xl gap-5 p-5 pb-12">
        <h1 className="sr-only">الوردية</h1>
        <OrdersNav base={base} active="shift" role={m.role} truckName={truck?.name} />
        <OfflineBar slug={slug} />
        {!truck ? (
          <Notice tone="warn" icon={CircleAlert}>ما أنت مربوط بعربة. كلّم صاحب العربة.</Notice>
        ) : (
          <ShiftPanel
            slug={slug}
            manager={isManager(m.role)}
            receivers={receivers}
            stock={stock?.length ? { truckId: truck.id, items: stock.map((i) => ({ id: i.id, name: i.name, packSize: i.pack_size })), due: Boolean(lastClosed && !(lastCount?.[0] && new Date(lastCount[0].at) >= new Date(lastClosed))) } : null}
            open={open && numbers ? {
              id: open.id, openedAt: open.opened_at, openedBy: name(open.opened_by), gap: Number(open.opening_gap ?? 0), numbers: numbers as ShiftNumbers,
              movements: (moves ?? []).map((x) => ({
                id: x.id, kind: x.kind, amount: Number(x.amount), category: x.category, note: x.note, by: name(x.by), receivedBy: x.received_by ? name(x.received_by) : null,
                at: x.at, voided: undone.has(x.id), reversal: x.reverses !== null,
              })),
            } : null}
            closed={(closed ?? []).map((s, i) => ({
              id: s.id, openedAt: s.opened_at, closedAt: s.closed_at!, openedBy: name(s.opened_by), closedBy: name(s.closed_by), gap: Number(s.opening_gap ?? 0), note: s.note,
              summary: summaries[i].data as ClosedShift["summary"],
            }))}
          />
        )}
      </main>
    </>
  );
}

export default function ShiftPage(props: PageProps<"/t/[slug]/shift">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Shift params={props.params} />
    </Suspense>
  );
}
