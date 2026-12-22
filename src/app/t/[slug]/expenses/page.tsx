import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { PageSkeleton } from "@/components/kit";
import { ManageShell } from "@/components/truck/manage-shell";
import { ExpensesManager } from "@/components/accounts/expenses-manager";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager, today as businessDay } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "المصاريف" };

async function Expenses({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) redirect(`${base}/login`);
  if (!isManager(me.member.role)) redirect(base || "/");

  const today = businessDay(me.member);
  const monthStart = `${today.slice(0, 8)}01`;
  const supabase = await supabaseServer();
  const [{ data: trucks }, { data: rows }, { data: drawer }, { data: bought }] = await Promise.all([
    supabase.from("trucks").select("id, name").eq("active", true).order("created_at"),
    supabase.from("expenses").select("id, category, amount, note, spent_on, truck_id").gte("spent_on", monthStart)
      .order("spent_on", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("cash_movements").select("expense_id").not("expense_id", "is", null).is("reverses", null).gte("at", `${monthStart}T00:00:00+03:00`),
    supabase.from("stock_moves").select("expense_id").eq("kind", "purchase").is("reverses", null).gte("at", `${monthStart}T00:00:00+03:00`),
  ]);
  const fromDrawer = new Set((drawer ?? []).map((d) => d.expense_id));

  const stock = new Set((bought ?? []).map((d) => d.expense_id));

  return (
    <ManageShell tenantName={me.member.tenant.name} base={base} help="expenses" title="المصاريف" subtitle={"بنزين وغاز وإيجار ورواتب. تنخصم من صافي الربح في التقارير." + (stock.size ? " شراء البضاعة تنخصم تكلفته لما تنباع." : "")}>
      <ExpensesManager slug={slug} today={today} trucks={trucks ?? []}
        expenses={(rows ?? []).map((e) => ({ id: e.id, category: e.category, amount: Number(e.amount), note: e.note, spentOn: e.spent_on, truckId: e.truck_id, drawer: fromDrawer.has(e.id), stock: stock.has(e.id) }))} />
    </ManageShell>
  );
}

export default function ExpensesPage(props: PageProps<"/t/[slug]/expenses">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Expenses params={props.params} />
    </Suspense>
  );
}
