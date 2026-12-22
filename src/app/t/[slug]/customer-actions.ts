"use server";

import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember } from "@/lib/session";
import { LOGIN_TEXT, errorText } from "@/lib/errors";

export type FoundCustomer = { id: string; plate: string | null; car: string; phone: string | null; orders_count: number; total_paid: number; last_order_at: string | null };

/** بحث المالك في العملاء. نداء مش رابط: عشان اللوحة والجوال ما يتكتبوش في سجل السيرفر */
export async function findCustomers(slug: string, query: string): Promise<{ rows?: FoundCustomer[]; error?: string }> {
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug) return { error: LOGIN_TEXT };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("find_customers", { p_tenant: me.member.tenant.id, p_query: String(query).slice(0, 40) });
  return error ? { error: errorText(error.message) } : { rows: data as FoundCustomer[] };
}

/** يمسح هوية العميل من كل مكان. الداتابيز بتتأكد إنه المالك وبتسجّل العملية */
export async function eraseCustomer(id: string): Promise<{ error?: string }> {
  if (!z.guid().safeParse(id).success) return { error: errorText("not_found") };
  const { error } = await (await supabaseServer()).rpc("erase_customer", { p_customer: id });
  return error ? { error: errorText(error.message) } : {};
}
