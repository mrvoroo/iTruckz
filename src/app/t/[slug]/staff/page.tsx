import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/kit";
import { notFound, redirect } from "next/navigation";
import { ManageShell } from "@/components/truck/manage-shell";
import { StaffManager, type StaffRow } from "@/components/truck/staff-manager";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "الموظفين" };

async function Staff({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) redirect(`${base}/login`);
  if (!isManager(me.member.role)) redirect(base || "/");

  const supabase = await supabaseServer();
  const [{ data: trucks }, { data: rows }] = await Promise.all([
    supabase.from("trucks").select("id, name").eq("active", true).order("created_at"),
    supabase.from("memberships").select("id, display_name, role, truck_id, active").order("created_at"),
  ]);
  const staff: StaffRow[] = (rows ?? []).map((r) => ({ id: r.id, displayName: r.display_name, role: r.role, truckId: r.truck_id, active: r.active }));

  return (
    <ManageShell tenantName={me.member.tenant.name} base={base} title="الموظفين" subtitle="كل موظف يدخل برمز من 4 أرقام، من جهاز العربة المربوط بس.">
      <StaffManager slug={slug} trucks={trucks ?? []} staff={staff} canManageAdmins={me.member.role === "owner"} />
    </ManageShell>
  );
}

export default function StaffPage(props: PageProps<"/t/[slug]/staff">) {
  return (
    <Suspense fallback={<PageSkeleton rows={4} />}>
      <Staff params={props.params} />
    </Suspense>
  );
}
