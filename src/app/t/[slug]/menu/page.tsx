import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { ManageShell } from "@/components/truck/manage-shell";
import { MenuManager, type Product } from "@/components/truck/menu-manager";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "المنيو" };

async function Menu({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) redirect(`${base}/login`);
  if (!isManager(me.member.role)) redirect(base || "/");

  const supabase = await supabaseServer();
  const [{ data: cats }, { data: rows }] = await Promise.all([
    supabase.from("categories").select("id, name").order("sort").order("name"),
    supabase.rpc("products_with_cost", { p_tenant: me.member.tenant.id }), // التكلفة للمدير بس، ومن الدالة دي
  ]);
  const products: Product[] = ((rows ?? []) as { id: string; name: string; price: number; cost: number; category_id: string | null; has_sugar: boolean; active: boolean }[]).map((p) => ({
    id: p.id, name: p.name, price: Number(p.price), cost: Number(p.cost), categoryId: p.category_id, hasSugar: p.has_sugar, active: p.active,
  }));

  return (
    <ManageShell tenantName={me.member.tenant.name} base={base} title="المنيو" subtitle="دوس على المنتج عشان تعدّله. الزرار اللي جنبه يوقفه مؤقتاً لو خلص.">
      <MenuManager slug={slug} categories={cats ?? []} products={products} />
    </ManageShell>
  );
}

export default function MenuPage(props: PageProps<"/t/[slug]/menu">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Menu params={props.params} />
    </Suspense>
  );
}
