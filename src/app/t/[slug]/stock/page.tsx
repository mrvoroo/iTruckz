import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageSkeleton } from "@/components/kit";
import { ErrorNote } from "@/components/error-note";
import { ManageShell } from "@/components/truck/manage-shell";
import { NoCost } from "@/components/stock/no-cost";
import { StockManager } from "@/components/stock/stock-manager";
import type { StockItem } from "@/components/stock/types";
import { errorText } from "@/lib/errors";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager, workingTruck } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "البضاعة" };

type Overview = {
  no_cost: string[];
  items: { id: string; name: string; pack_size: number; pack_price: number | null; low_at: number; active: boolean; balance: number; counted_at: string | null; usage: { product_id: string | null; option_id: string | null; qty: number; instead_of: string | null }[] }[];
  gaps: { at: string; name: string; diff: number; value: number | null; staff: string | null; people: string[] | null }[];
  moves: { id: string; kind: "purchase" | "waste"; at: string; name: string; qty: number; amount: number | null; note: string | null; by: string | null; from_order: boolean; undo: boolean }[];
};

async function Stock({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const m = (await currentMember())?.member;
  if (!m || m.tenant.slug !== slug) redirect(`${base}/login`);
  if (!isManager(m.role)) redirect(base || "/");

  const supabase = await supabaseServer();
  const [{ data: trucks }, mine, { data: products }, { data: groups }, { data: options }, { data: people }, { truck: asked }] = await Promise.all([
    supabase.from("trucks").select("id, name").eq("active", true).order("created_at"),
    workingTruck(m),
    supabase.from("products").select("id, name").eq("active", true).order("sort").order("name"),
    supabase.from("option_groups").select("id, name").eq("active", true).order("sort"),
    supabase.from("options").select("id, group_id, name").eq("active", true).order("sort").order("id"),
    supabase.from("memberships").select("user_id, display_name"),
    searchParams,
  ]);
  const truck = trucks?.find((t) => t.id === asked) ?? mine;
  const [{ data, error }, { data: shift }] = truck
    ? await Promise.all([supabase.rpc("stock_overview", { p_tenant: m.tenant.id, p_truck: truck.id }), supabase.from("shifts").select("id").eq("truck_id", truck.id).is("closed_at", null).limit(1)])
    : [{ data: null, error: null }, { data: null }];
  const o = data as Overview | null;
  const name = (id: string | null) => people?.find((p) => p.user_id === id)?.display_name ?? "";
  const items = (o?.items ?? []).map((i): StockItem => ({
    id: i.id, name: i.name, packSize: i.pack_size, packPrice: i.pack_price, lowAt: i.low_at, active: i.active, balance: i.balance, countedAt: i.counted_at,
    usage: i.usage.map((u) => ({ productId: u.product_id, optionId: u.option_id, qty: u.qty, instead: u.instead_of })),
  }));

  return (
    <ManageShell tenantName={m.tenant.name} base={base} help="stock" title="البضاعة" subtitle="كم باقي عندك، وكم ناقص.">
      {items.length && (trucks?.length ?? 0) > 1 ? (
        <nav aria-label="العربة" className="flex flex-wrap gap-2">
          {trucks!.map((t) => (
            <Link key={t.id} href={`${base}/stock?truck=${t.id}`} aria-current={t.id === truck?.id ? "page" : undefined}
              className={cn("inline-flex min-h-12 items-center rounded-full border-2 px-4 text-sm font-semibold", t.id === truck?.id ? "border-sky-700 bg-sky-700 text-white" : "border-line bg-card text-ink-2 hover:border-sky-200")}>{t.name}</Link>
          ))}
        </nav>
      ) : null}
      <NoCost names={o?.no_cost ?? []} base={base} />
      {error ? <ErrorNote text={errorText(error.message)} /> : !products?.length && !items.length ? (
        <EmptyState icon={UtensilsCrossed} title="المنيو أول" text="البضاعة تنقص مع البيع، فلازم يكون عندك أصناف تنباع."><Button asChild size="lg"><Link href={`${base}/menu`}>افتح المنيو</Link></Button></EmptyState>
      ) : truck ? (
        <StockManager key={truck.id} slug={slug} truckId={truck.id} shiftOpen={Boolean(shift?.length)} items={items}
          menu={{ products: products ?? [], groups: (groups ?? []).map((g) => ({ ...g, options: (options ?? []).filter((x) => x.group_id === g.id).map((x) => ({ id: x.id, name: x.name })) })).filter((g) => g.options.length) }}
          gaps={(o?.gaps ?? []).map((g) => ({ key: `${g.at}${g.name}`, at: g.at, name: g.name, diff: g.diff, value: Number(g.value ?? 0), who: g.staff ? name(g.staff) : (g.people ?? []).map(name).filter(Boolean).join(" و") || null }))}
          moves={(o?.moves ?? []).map((x) => ({ id: x.id, kind: x.kind, at: x.at, name: x.name, qty: x.qty, amount: x.amount === null ? null : Number(x.amount), note: x.note, who: name(x.by), fromOrder: x.from_order, undo: x.undo }))} />
      ) : null}
    </ManageShell>
  );
}

export default function StockPage(props: PageProps<"/t/[slug]/stock">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Stock params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
