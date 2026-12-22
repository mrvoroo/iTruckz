import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { ManageShell } from "@/components/truck/manage-shell";
import { MenuManager, type Product } from "@/components/truck/menu-manager";
import type { Group } from "@/components/truck/option-groups";
import { NextStep } from "@/components/truck/first-steps";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager, today as businessDay } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "المنيو" };

async function Menu({ params, searchParams }: PageProps<"/t/[slug]/menu">) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) redirect(`${base}/login`);
  if (!isManager(me.member.role)) redirect(base || "/");

  const supabase = await supabaseServer();
  const [{ data: cats }, { data: rows }, { data: sold }, { data: grps }, { data: opts }, { data: links }] = await Promise.all([
    supabase.from("categories").select("id, name").order("sort").order("name"),
    supabase.rpc("products_with_cost", { p_tenant: me.member.tenant.id }), // التكلفة للمدير بس، ومن الدالة دي
    supabase.from("products").select("id, sold_out_on, sample_price"),
    supabase.from("option_groups").select("id, name, min_pick, max_pick, ask").eq("active", true).order("sort"),
    supabase.rpc("options_with_cost", { p_tenant: me.member.tenant.id }),
    supabase.from("product_option_groups").select("product_id, group_id").order("sort"),
  ]);
  const products: Product[] = ((rows ?? []) as { id: string; name: string; price: number; cost: number; category_id: string | null; active: boolean }[]).map((p) => ({
    id: p.id, name: p.name, price: Number(p.price), cost: Number(p.cost), categoryId: p.category_id, active: p.active,
    soldOut: (sold ?? []).some((s) => s.id === p.id && s.sold_out_on === businessDay(me.member!)), sample: (sold ?? []).some((s) => s.id === p.id && s.sample_price), groupIds: (links ?? []).filter((l) => l.product_id === p.id).map((l) => l.group_id),
  }));
  const groups: Group[] = (grps ?? []).map((g) => ({
    id: g.id, name: g.name, min: g.min_pick, max: g.max_pick, ask: g.ask, productIds: (links ?? []).filter((l) => l.group_id === g.id).map((l) => l.product_id),
    options: ((opts ?? []) as { id: string; group_id: string; name: string; price: number; cost: number }[]).filter((o) => o.group_id === g.id)
      .map((o) => ({ id: o.id, name: o.name, price: Number(o.price) ? String(o.price) : "", cost: Number(o.cost) ? String(o.cost) : "" })),
  }));

  return (
    <ManageShell wide tenantName={me.member.tenant.name} base={base} help="menu" title="المنيو" subtitle="اضغط على المنتج وتعدّله. الزر اللي جنبه يوقفه عن البيع.">
      {(await searchParams).first && products.length && !products.some((p) => p.sample) ? <NextStep href={`${base}/staff?first=1`} done="المنيو جاهز" next="الخطوة الجاية: الموظف" /> : null}
      <MenuManager slug={slug} businessType={me.member.tenant.businessType} categories={cats ?? []} products={products} groups={groups} />
    </ManageShell>
  );
}

export default function MenuPage(props: PageProps<"/t/[slug]/menu">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Menu {...props} />
    </Suspense>
  );
}
