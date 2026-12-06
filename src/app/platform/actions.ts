"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";

export type ActionResult = { ok?: boolean; error?: string };

const ERRORS: Record<string, string> = {
  forbidden: "مالكش صلاحية.",
  invalid_months: "المدة غلط.",
  invalid_amount: "المبلغ غلط.",
  invalid_method: "طريقة الدفع غلط.",
  invalid_extra: "عدد العربات الزيادة غلط.",
  not_trial: "العميل مش في التجربة.",
};
const err = (m: string) => Object.entries(ERRORS).find(([k]) => m.includes(k))?.[1] ?? "حصلت مشكلة. جرّب تاني";

const activateSchema = z.object({
  tenantId: z.guid(),
  plan: z.enum(["basic", "pro", "fleet"]),
  months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]),
  amount: z.coerce.number().min(0).max(100000),
  method: z.enum(["transfer", "stc_pay", "cash", "other"]),
  reference: z.string().trim().max(80).optional(),
  extraTrucks: z.coerce.number().int().min(0).max(50),
});

export async function activateSubscription(input: unknown): Promise<ActionResult> {
  const p = activateSchema.safeParse(input);
  if (!p.success) return { error: "البيانات ناقصة" };
  const v = p.data;
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("activate_subscription", {
    p_tenant: v.tenantId, p_plan: v.plan, p_months: v.months, p_amount: v.amount, p_method: v.method,
    p_reference: v.reference ?? null, p_extra_trucks: v.plan === "fleet" ? v.extraTrucks : 0,
  });
  if (error) return { error: err(error.message) };
  refresh();
  return { ok: true };
}

export async function setTenantSuspended(tenantId: string, suspend: boolean): Promise<ActionResult> {
  if (!z.guid().safeParse(tenantId).success) return { error: "العميل غلط" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_tenant_status", { p_tenant: tenantId, p_suspend: suspend });
  if (error) return { error: err(error.message) };
  refresh();
  return { ok: true };
}

export async function extendTrial(tenantId: string, days: number): Promise<ActionResult> {
  if (!z.guid().safeParse(tenantId).success) return { error: "العميل غلط" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("extend_trial", { p_tenant: tenantId, p_days: days });
  if (error) return { error: err(error.message) };
  refresh();
  return { ok: true };
}
