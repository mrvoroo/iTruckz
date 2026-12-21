"use server";

import { refresh } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, isManager, workingTruck } from "@/lib/session";
import { cashSchema, expenseSchema, settingsSchema, firstError } from "@/lib/validation";

export type ActionResult = { ok?: boolean; error?: string };

async function member(slug: string) {
  const me = await currentMember();
  const m = me?.member;
  return me && m && m.tenant.slug === slug ? { ...m, userId: me.userId } : null;
}

const ERRORS: Record<string, string> = {
  forbidden: "مالكش صلاحية على الوردية دي.",
  shift_closed: "الوردية اتقفلت خلاص.",
  invalid_amount: "المبلغ غلط.",
  invoice_requires_payment: "الفاتورة بتطلع بعد الدفع.",
  vat_number_missing: "الطلب عليه ضريبة والرقم الضريبي محذوف. أضفه من الإعدادات أول.",
  vat_number_linked: "الرقم الضريبي مربوط بهيئة الزكاة. تواصل مع الدعم لو تبي تغيّره.",
  tenants_vat_format: "الرقم الضريبي 15 رقم يبدأ وينتهي بـ 3.",
};
const err = (msg: string) => Object.entries(ERRORS).find(([k]) => msg.includes(k))?.[1] ?? "حصلت مشكلة. جرّب تاني";

// ---------- الوردية ----------
export async function openShift(slug: string, opening: unknown): Promise<ActionResult> {
  const m = await member(slug);
  if (!m) return { error: "سجّل دخولك تاني" };
  const p = cashSchema.safeParse(opening);
  if (!p.success) return { error: firstError(p.error) };
  const truck = await workingTruck(m);
  if (!truck) return { error: "إنت مش مربوط بعربة" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("open_shift", { p_tenant: m.tenant.id, p_truck: truck.id, p_opening: p.data });
  if (error) return { error: err(error.message) };
  refresh();
  return { ok: true };
}

export type ShiftResult = { ok?: boolean; error?: string; difference?: number; expected?: number };

export async function closeShift(slug: string, shiftId: string, counted: unknown, note: string): Promise<ShiftResult> {
  const m = await member(slug);
  if (!m) return { error: "سجّل دخولك تاني" };
  const p = cashSchema.safeParse(counted);
  if (!p.success) return { error: firstError(p.error) };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("close_shift", { p_shift: shiftId, p_counted: p.data, p_note: note.trim().slice(0, 200) });
  if (error) return { error: err(error.message) };
  refresh();
  const s = data as { difference: number; expected_cash: number };
  return { ok: true, difference: Number(s.difference), expected: Number(s.expected_cash) };
}

// ---------- المصاريف ----------
export async function saveExpense(slug: string, input: unknown): Promise<ActionResult> {
  const m = await member(slug);
  if (!m || !isManager(m.role)) return { error: "المالك أو الأدمن بس" };
  const p = expenseSchema.safeParse(input);
  if (!p.success) return { error: firstError(p.error) };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("expenses").insert({
    tenant_id: m.tenant.id, truck_id: p.data.truckId, category: p.data.category, amount: p.data.amount,
    spent_on: p.data.spentOn, note: p.data.note ?? null, created_by: m.userId,
  });
  if (error) return { error: "ما قدرنا نحفظ المصروف" };
  refresh();
  return { ok: true };
}

export async function deleteExpense(slug: string, id: string): Promise<ActionResult> {
  const m = await member(slug);
  if (!m || !isManager(m.role)) return { error: "المالك أو الأدمن بس" };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("expenses").delete().eq("id", id).eq("tenant_id", m.tenant.id);
  if (error) return { error: "ما قدرنا نمسح المصروف" };
  refresh();
  return { ok: true };
}

// ---------- الفاتورة ----------
/** يطلّع فاتورة الطلب (أو يرجّع اللي طلعت قبل كده) */
export async function issueInvoice(slug: string, orderId: string): Promise<{ id?: string; number?: number; error?: string }> {
  const m = await member(slug);
  if (!m) return { error: "سجّل دخولك تاني" };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("issue_invoice", { p_order: orderId });
  if (error) return { error: err(error.message) };
  const inv = data as { id: string; number: number };
  return { id: inv.id, number: inv.number };
}

// ---------- بيانات العربة والفاتورة (المالك) ----------
export async function saveSettings(slug: string, input: unknown): Promise<ActionResult> {
  const m = await member(slug);
  if (!m || m.role !== "owner") return { error: "المالك بس" };
  const p = settingsSchema.safeParse(input);
  if (!p.success) return { error: firstError(p.error) };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("tenants").update({ name: p.data.name, city: p.data.city, vat_number: p.data.vatNumber }).eq("id", m.tenant.id);
  if (error) return { error: err(error.message) };
  refresh();
  return { ok: true };
}
