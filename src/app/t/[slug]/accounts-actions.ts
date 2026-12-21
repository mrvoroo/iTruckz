"use server";

import { refresh } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, isManager, workingTruck } from "@/lib/session";
import { alertRulesSchema, cashMovementSchema, cashSchema, expenseSchema, handoverSchema, settingsSchema, firstError } from "@/lib/validation";
import { checkPin } from "@/lib/check-pin";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type ActionResult = { ok?: boolean; error?: string; code?: "shift_already_open" };

async function member(slug: string) {
  const me = await currentMember();
  const m = me?.member;
  return me && m && m.tenant.slug === slug ? { ...m, userId: me.userId } : null;
}

const ERRORS: Record<string, string> = {
  forbidden: "مالكش صلاحية على الوردية دي.",
  shift_closed: "الوردية تقفّلت خلاص.",
  shift_already_open: "الوردية مفتوحة من جهاز ثاني. كمّل عليها.",
  more_than_counted: "المبلغ أكثر من الكاش اللي انعدّ.",
  category_required: "اختر نوع المصروف.",
  note_required: "اكتب المصروف راح في إيش.",
  invalid_receiver: "المستلم لازم يكون مدير شغّال.",
  pin_required: "لازم رمز المستلم.",
  already_voided: "الحركة هذي تراجعوا عنها من قبل.",
  reason_required: "اكتب السبب.",
  expense_locked: "المصروف هذا طلع من درج الوردية. تراجع عنه من شاشة الوردية.",
  invalid_rule: "فيه رقم غير صحيح.",
  invalid_amount: "المبلغ غلط.",
  invoice_requires_payment: "الفاتورة بتطلع بعد الدفع.",
  vat_number_missing: "الطلب عليه ضريبة والرقم الضريبي محذوف. أضفه من الإعدادات أول.",
  vat_number_linked: "الرقم الضريبي مربوط بهيئة الزكاة. تواصل مع الدعم لو تبي تغيّره.",
  tenants_vat_format: "الرقم الضريبي 15 رقم يبدأ وينتهي بـ 3.",
};
const err = (msg: string) => Object.entries(ERRORS).find(([k]) => msg.includes(k))?.[1] ?? "حصلت مشكلة. جرّب تاني";

// ---------- الوردية ----------
/** truckId: عربة الطلب اللي محتاج وردية. من غيره = العربة اللي شغال عليها */
export async function openShift(slug: string, opening: unknown, truckId?: string): Promise<ActionResult> {
  const m = await member(slug);
  if (!m) return { error: "سجّل دخولك تاني" };
  const p = cashSchema.safeParse(opening);
  if (!p.success) return { error: firstError(p.error) };
  const truck = truckId ?? (await workingTruck(m))?.id;
  if (!truck) return { error: "إنت مش مربوط بعربة" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("open_shift", { p_tenant: m.tenant.id, p_truck: truck, p_opening: p.data });
  refresh(); // حتى لو مفتوحة من جهاز ثاني: الشاشة تعرضها
  if (error) return { error: err(error.message), code: error.message.includes("shift_already_open") ? "shift_already_open" : undefined };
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

// ---------- حركة الدرج ----------
export async function addCashMovement(slug: string, input: unknown): Promise<ActionResult> {
  const m = await member(slug);
  if (!m) return { error: "سجّل دخولك مرة ثانية" };
  const p = cashMovementSchema.safeParse(input);
  if (!p.success) return { error: firstError(p.error) };
  const v = p.data;
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("add_cash_movement", { p_shift: v.shiftId, p_kind: v.kind, p_amount: v.amount, p_category: v.kind === "expense" ? v.category : null, p_note: v.note ?? null });
  if (error) return { error: err(error.message) };
  refresh();
  return { ok: true };
}

/** تسليم كاش: المدير يسجل إنه استلم. المندوب يسلّم والمستلم يكتب رمزه على نفس الجهاز */
export async function handover(slug: string, input: unknown): Promise<ActionResult> {
  const m = await member(slug);
  if (!m) return { error: "سجّل دخولك مرة ثانية" };
  const p = handoverSchema.safeParse(input);
  if (!p.success) return { error: firstError(p.error) };
  const v = p.data;
  if (isManager(m.role)) {
    const supabase = await supabaseServer();
    const { error } = await supabase.rpc("add_cash_movement", { p_shift: v.shiftId, p_kind: "handover", p_amount: v.amount, p_category: null, p_note: v.note ?? null });
    if (error) return { error: err(error.message) };
  } else {
    if (!v.receiverId) return { error: "اختر مين استلم" };
    const checked = await checkPin(m.tenant.id, v.receiverId, v.pin);
    if (checked.error) return { error: checked.error };
    // الداتابيز بتتأكد إن المسلّم على العربة دي وإن المستلم مدير فيها
    const { error } = await supabaseAdmin().rpc("record_handover", { p_shift: v.shiftId, p_amount: v.amount, p_note: v.note ?? null, p_by: m.userId, p_receiver: v.receiverId });
    if (error) return { error: err(error.message) };
  }
  refresh();
  return { ok: true };
}

export async function voidMovement(slug: string, id: string, reason: string): Promise<ActionResult> {
  const m = await member(slug);
  if (!m || !isManager(m.role)) return { error: "المدير بس يتراجع عن حركة" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("void_cash_movement", { p_movement: id, p_reason: reason });
  if (error) return { error: err(error.message) };
  refresh();
  return { ok: true };
}

// ---------- التنبيهات ----------
/** «شفته» للمالك بس. من غير id = كلهم */
export async function seeAlerts(slug: string, id: string | null): Promise<ActionResult> {
  const m = await member(slug);
  if (!m || m.role !== "owner") return { error: "المالك بس" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("see_alerts", { p_tenant: m.tenant.id, p_ids: id ? [id] : null });
  if (error) return { error: err(error.message) };
  refresh();
  return { ok: true };
}

export async function closeRejected(slug: string, id: string, note: string): Promise<ActionResult> {
  const m = await member(slug);
  if (!m || !isManager(m.role)) return { error: "المدير بس يقفله" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("close_rejected", { p_id: id, p_note: note });
  if (error) return { error: err(error.message) };
  refresh();
  return { ok: true };
}

export async function saveAlertRules(slug: string, input: unknown): Promise<ActionResult> {
  const m = await member(slug);
  if (!m || !isManager(m.role)) return { error: "المدير بس" };
  const p = alertRulesSchema.safeParse(input);
  if (!p.success) return { error: ERRORS.invalid_rule };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_alert_rules", { p_tenant: m.tenant.id, p_rules: p.data });
  if (error) return { error: err(error.message) };
  refresh();
  return { ok: true };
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
  if (error) return { error: error.message.includes("expense_locked") ? ERRORS.expense_locked : "ما قدرنا نمسح المصروف" };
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
