import "server-only";
import { headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { ROOT_DOMAIN, supabaseConfigured } from "@/lib/env";
import { businessToday } from "@/lib/business-day";
import { afterLogin, platformHome, tenantBase, tenantHome } from "@/lib/host";

export type Role = "owner" | "admin" | "runner" | "kitchen";

export type Membership = {
  id: string;
  role: Role;
  displayName: string;
  truckId: string | null;
  tenant: { id: string; name: string; slug: string; businessType: string; status: string; trialEndsAt: string; paidUntil: string | null; dayCutoff: string };
};

export async function requestHost(): Promise<string | null> {
  const h = await headers();
  return (h.get("x-forwarded-host") ?? h.get("host"))?.split(",")[0].trim() ?? null;
}

/** المستخدم الحالي وعضويته (لو فيه). كل شي يمر على RLS. */
export async function currentMember(): Promise<{ userId: string; member: Membership | null } | null> {
  if (!supabaseConfigured) return null;
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: m } = await supabase
    .from("memberships")
    .select("id, role, display_name, truck_id, tenants(id, name, slug, business_type, status, trial_ends_at, paid_until, day_cutoff)")
    .eq("user_id", data.user.id)
    .eq("active", true)
    .maybeSingle();
  const t = m?.tenants as unknown as { id: string; name: string; slug: string; business_type: string; status: string; trial_ends_at: string; paid_until: string | null; day_cutoff: string } | null;
  return {
    userId: data.user.id,
    member:
      m && t
        ? {
            id: m.id,
            role: m.role as Role,
            displayName: m.display_name,
            truckId: m.truck_id,
            tenant: { id: t.id, name: t.name, slug: t.slug, businessType: t.business_type, status: t.status, trialEndsAt: t.trial_ends_at, paidUntil: t.paid_until, dayCutoff: t.day_cutoff },
          }
        : null,
  };
}

export const isManager = (r: Role) => r === "owner" || r === "admin";

/** الرابط اللي يروح له المستخدم بعد الدخول */
export async function homeFor(slug: string): Promise<string> {
  const host = await requestHost();
  const proto = host?.startsWith("localhost") ? "http" : "https";
  return tenantHome(host, ROOT_DOMAIN, slug, proto);
}

/** بعد الدخول: المطوّر للوحته، والمالك لعربته، والجديد للتسجيل. null لو مفيش حد داخل */
export async function landing(next?: string | null): Promise<string | null> {
  const me = await currentMember();
  if (!me) return null;
  const { data: status } = await (await supabaseServer()).rpc("platform_admin_status");
  const host = await requestHost();
  return afterLogin({
    admin: status === "ok" || status === "needs_mfa",
    platform: platformHome(host, ROOT_DOMAIN, host?.includes("localhost") ? "http" : "https"),
    tenant: me.member ? await homeFor(me.member.tenant.slug) : null,
    next,
  });
}

/** بداية روابط العربة على الدومين الحالي */
export async function baseFor(slug: string): Promise<string> {
  return tenantBase(await requestHost(), ROOT_DOMAIN, slug);
}

/** أيام التجربة الباقية (0 لو خلصت) */
export function trialDaysLeft(trialEndsAt: string, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(trialEndsAt).getTime() - now) / 86_400_000));
}

/** نفس قاعدة app.truck_limit في الداتابيز (للعرض بس، والداتابيز هي اللي بتمنع) */
export function truckLimit(t: { status: string; plan: string; extra_trucks: number } | null): number {
  if (!t) return 1;
  if (t.status === "trial") return 3;
  if (t.plan === "fleet") return 3 + Math.max(0, t.extra_trucks ?? 0);
  return 1;
}

export { canSell, renewal } from "./subscription";

/** العربة اللي الشخص بيشتغل عليها: الموظف عربته، والمدير عربة الجهاز المربوط أو أول عربة */
export async function workingTruck(m: Membership): Promise<{ id: string; name: string } | null> {
  const supabase = await supabaseServer();
  const { data: trucks } = await supabase.from("trucks").select("id, name").eq("active", true).order("created_at");
  const list = trucks ?? [];
  if (m.role === "runner" || m.role === "kitchen") return list.find((t) => t.id === m.truckId) ?? null;
  const { currentDevice } = await import("@/lib/device");
  const device = await currentDevice();
  return list.find((t) => device && t.id === device.truckId) ?? list[0] ?? null;
}

/** يوم الشغل دلوقتي (نفس business_day في الداتابيز) */
export const today = (m: Membership) => businessToday(m.tenant.dayCutoff);
