import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { TruckHeader } from "@/components/truck/truck-header";
import { OrdersNav } from "@/components/orders/orders-nav";
import { ShiftPanel, type ShiftNumbers, type ClosedShift } from "@/components/accounts/shift-panel";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, workingTruck } from "@/lib/session";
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
  const [{ data: open }, { data: closed }] = truck
    ? await Promise.all([
        supabase.from("shifts").select("id, opened_at, opening_cash").eq("truck_id", truck.id).is("closed_at", null).maybeSingle(),
        supabase.from("shifts").select("id, opened_at, closed_at, summary").eq("truck_id", truck.id).not("closed_at", "is", null)
          .order("closed_at", { ascending: false }).limit(5),
      ])
    : [{ data: null }, { data: [] }];
  // الكاش اللي اترفع بعد التقفيل بيتحسب من الدفتر دلوقتي، مش من ملخص الوردية المحفوظ
  const summaries = await Promise.all((closed ?? []).map((s) => supabase.rpc("shift_summary", { p_shift: s.id })));
  const { data: numbers } = open ? await supabase.rpc("shift_summary", { p_shift: open.id }) : { data: null };

  return (
    <>
      <TruckHeader name={m.tenant.name} home={base || "/"} />
      <main className="mx-auto grid max-w-xl gap-4 p-5">
        <OrdersNav base={base} active="shift" role={m.role} truckName={truck?.name} />
        {!truck ? (
          <p className="rounded-2xl bg-warn-bg p-4 font-semibold text-warn">إنت مش مربوط بعربة. كلّم صاحب العربة.</p>
        ) : (
          <ShiftPanel
            slug={slug}
            open={open ? { id: open.id, openedAt: open.opened_at, numbers: numbers as ShiftNumbers } : null}
            closed={(closed ?? []).map((s, i) => ({ id: s.id, openedAt: s.opened_at, closedAt: s.closed_at!, summary: (summaries[i].data ?? s.summary) as ClosedShift["summary"] }))}
          />
        )}
      </main>
    </>
  );
}

export default function ShiftPage(props: PageProps<"/t/[slug]/shift">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Shift params={props.params} />
    </Suspense>
  );
}
