import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { TruckHeader } from "@/components/truck/truck-header";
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
    <>
      <TruckHeader name={me.member.tenant.name} home={base || "/"} />
      <main className="mx-auto grid max-w-xl gap-5 p-5">
        <div>
          <Link href={base || "/"} className="inline-flex items-center gap-1 text-sm font-semibold text-sky-700"><ChevronRight className="size-4" /> الرئيسية</Link>
          <h1 className="mt-2 font-display text-2xl font-bold">الموظفين</h1>
          <p className="mt-1 text-ink-3">كل موظف يدخل برمز من 4 أرقام، من جهاز العربة المربوط بس.</p>
        </div>
        <StaffManager slug={slug} trucks={trucks ?? []} staff={staff} canManageAdmins={me.member.role === "owner"} />
      </main>
    </>
  );
}

export default function StaffPage(props: PageProps<"/t/[slug]/staff">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Staff params={props.params} />
    </Suspense>
  );
}
