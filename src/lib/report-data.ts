import "server-only";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { baseFor, currentMember, isManager, today as businessDay, type Membership } from "@/lib/session";
import { SLUG_RE } from "@/lib/slug";
import { calendarDay } from "@/lib/business-day";
import { parseRange, reportQuery, type Query, type Range } from "@/lib/reports";

export type Search = Record<string, string | string[] | undefined>;
export type ReportCtx = {
  slug: string; base: string; m: Membership; today: string; range: Range; trucks: { id: string; name: string }[]; truck: string | null;
  /** رابط تقرير بنفس الفترة والعربة. view فاضي = أول شاشة */
  link: (view?: string, more?: Query) => string;
  /** رابط الطلبات اللي عملت رقم */
  orders: (metric: string, more?: Query) => string;
  rpc: <T>(fn: string, args?: Record<string, unknown>) => Promise<T | null>;
};

/** الدخول والفترة والعربة لكل صفحات التقارير. مدير بس (والدوال نفسها بترفض غيره). calendar: «اليوم» بالتقويم (الضريبة) */
export async function reportCtx(slug: string, sp: Search, calendar = false, pick?: (today: string) => Range): Promise<ReportCtx> {
  if (!SLUG_RE.test(slug)) notFound();
  const base = await baseFor(slug);
  const m = (await currentMember())?.member;
  if (!m || m.tenant.slug !== slug) redirect(`${base}/login`);
  if (!isManager(m.role)) redirect(base || "/");

  const supabase = await supabaseServer();
  const { data } = await supabase.from("trucks").select("id, name").eq("active", true).order("created_at");
  const trucks = data ?? [];
  const truck = trucks.length > 1 && trucks.some((t) => t.id === sp.truck) ? (sp.truck as string) : null;
  const today = calendar ? calendarDay() : businessDay(m), range = pick?.(today) ?? parseRange(sp, today);
  const link = (view = "", more: Query = {}) => `${base}/reports${view && `/${view}`}?${reportQuery(range, truck, more)}`;
  return {
    slug, base, m, today, range, trucks, truck, link,
    orders: (metric, more) => link("orders", { metric, ...more }),
    rpc: async <T,>(fn: string, args: Record<string, unknown> = { p_from: range.from, p_to: range.to, p_truck: truck }) => {
      const { data, error } = await supabase.rpc(fn, { p_tenant: m.tenant.id, ...args });
      if (error) { console.error("report", fn, error.code, error.message); return null; }
      return data as T;
    },
  };
}
