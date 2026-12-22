import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { PageSkeleton } from "@/components/kit";
import { ManageShell } from "@/components/truck/manage-shell";
import { AlertsPanel, type RejectedItem, type Rules } from "@/components/alerts/alerts-panel";
import { PAYMENT_LABEL } from "@/components/orders/labels";
import { ALERT_GUIDE } from "@/components/alerts/alert-guide";
import { alertText, type AlertKind } from "@/lib/alert-text";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, baseFor, isManager } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";

export const metadata: Metadata = { title: "التنبيهات" };

const DEFAULT_RULES: Rules = { blind_count: true, shortage_limit: 10, expense_limit: 100, cancel_pct: 5, cancel_min: 3, discount_limit: 10, discount_pct: 5, unpaid_minutes: 30, open_hours: 16, stock_pct: 3, stock_units: 3, stock_required: true };
type Payload = { items?: { product_id?: string; qty?: number }[]; plate?: string; car_type?: string; car_color?: string; payment_method?: string };

async function Alerts({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) redirect(`${base}/login`);
  if (!isManager(me.member.role)) redirect(base || "/");

  const supabase = await supabaseServer();
  await supabase.rpc("scan_alerts", { p_tenant: me.member.tenant.id });
  const [{ data: rows }, { data: rejected }, { data: rules }, { data: people }, { data: trucks }, { data: products }, { data: stock }] = await Promise.all([
    supabase.from("alerts").select("id, kind, severity, actor, truck_id, data, at, seen_at, resolved_at").order("at", { ascending: false }).limit(100),
    supabase.from("rejected_orders").select("id, payload, reason, total, by, at").is("closed_at", null).order("at", { ascending: false }).limit(50),
    supabase.from("alert_rules").select("blind_count, shortage_limit, expense_limit, cancel_pct, cancel_min, discount_limit, discount_pct, unpaid_minutes, open_hours, stock_pct, stock_units, stock_required").maybeSingle(),
    supabase.from("memberships").select("user_id, display_name"),
    supabase.from("trucks").select("id, name"),
    supabase.from("products").select("id, name"),
    supabase.from("stock_items").select("id").limit(1),
  ]);
  const names = new Map((people ?? []).map((p) => [p.user_id as string, p.display_name as string]));
  const productName = new Map((products ?? []).map((p) => [p.id as string, p.name as string]));
  const truckName = (id: string | null) => ((trucks?.length ?? 0) > 1 ? trucks?.find((t) => t.id === id)?.name ?? null : null);

  return (
    <ManageShell tenantName={me.member.tenant.name} base={base} help="alerts" title="التنبيهات" subtitle="أي شي غريب في الكاش أو الطلبات: إيش صار ومين ومتى.">
      <AlertsPanel stock={Boolean(stock?.length)} slug={slug} owner={me.member.role === "owner"} rules={(rules as Rules | null) ?? DEFAULT_RULES}
        alerts={(rows ?? []).map((a) => {
          const guide = ALERT_GUIDE[a.kind as AlertKind];
          const amount = guide?.amount ? (a.data as Record<string, unknown> | null)?.[guide.amount] : null;
          return {
          id: a.id, severity: a.severity, title: guide?.title ?? "تنبيه يحتاج مراجعة", todo: guide?.todo ?? null, amount: amount ? Math.abs(Number(amount)) : null, text: alertText(a.kind, (a.data ?? {}) as Record<string, unknown>, names), who: names.get(a.actor) ?? null,
          truck: truckName(a.truck_id), at: a.at, seen: a.seen_at !== null, resolved: a.resolved_at !== null,
          };
        })}
        rejected={(rejected ?? []).map((r): RejectedItem => {
          const p = (r.payload ?? {}) as Payload;
          return {
            id: r.id, reason: r.reason, who: names.get(r.by) ?? "", at: r.at, total: r.total === null ? null : Number(r.total),
            items: (p.items ?? []).map((i) => `${i.qty}× ${productName.get(String(i.product_id)) ?? "منتج"}`).join("، "),
            car: [p.car_type, p.car_color, p.plate].filter(Boolean).join(" "), payment: PAYMENT_LABEL[p.payment_method as keyof typeof PAYMENT_LABEL] ?? "",
          };
        })} />
    </ManageShell>
  );
}

export default function AlertsPage(props: PageProps<"/t/[slug]/alerts">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Alerts params={props.params} />
    </Suspense>
  );
}
