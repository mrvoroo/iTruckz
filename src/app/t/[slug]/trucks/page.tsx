import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/kit";
import { notFound, redirect } from "next/navigation";
import { ManageShell } from "@/components/truck/manage-shell";
import { TrucksManager, type TruckRow } from "@/components/truck/trucks-manager";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, truckLimit } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "العربات" };

async function Trucks({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) redirect(`${base}/login`);
  if (me.member.role !== "owner") redirect(base || "/");

  const supabase = await supabaseServer();
  const [{ data: trucks }, { data: staff }, { data: tenant }] = await Promise.all([
    supabase.from("trucks").select("id, name, active").order("created_at"),
    supabase.from("memberships").select("truck_id").eq("active", true).not("truck_id", "is", null),
    supabase.from("tenants").select("status, plan, extra_trucks").eq("id", me.member.tenant.id).single(),
  ]);
  const rows: TruckRow[] = (trucks ?? []).map((t) => ({ ...t, staff: (staff ?? []).filter((s) => s.truck_id === t.id).length }));

  return (
    <ManageShell tenantName={me.member.tenant.name} base={base} help="trucks" title="العربات" subtitle="كل عربة لها موظفينها وجهازها. الموظف يشوف طلبات عربته بس.">
      <TrucksManager slug={slug} trucks={rows} limit={truckLimit(tenant)} />
    </ManageShell>
  );
}

export default function TrucksPage(props: PageProps<"/t/[slug]/trucks">) {
  return (
    <Suspense fallback={<PageSkeleton rows={2} />}>
      <Trucks params={props.params} />
    </Suspense>
  );
}
