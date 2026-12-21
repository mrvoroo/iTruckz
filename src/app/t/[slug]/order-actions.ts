"use server";

import { refresh } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, isManager } from "@/lib/session";
import { orderSchema, rejectedSchema, bankAccountSchema, PAYMENT_METHODS, type PaymentMethod, firstError } from "@/lib/validation";

/** code = shift_required: الشاشة تفتح «ابدأ الوردية» وتكمّل نفس الخطوة */
export type ActionResult = { ok?: boolean; error?: string; code?: "shift_required" };

async function member(slug: string) {
  const me = await currentMember();
  const m = me?.member;
  return m && m.tenant.slug === slug ? m : null;
}

const ORDER_ERRORS: Record<string, string> = {
  subscription_inactive: "اشتراك العربة متوقف، فالبيع واقف.",
  forbidden_truck: "إنت مش مسجّل على العربة دي.",
  forbidden: "مالكش صلاحية تعمل طلبات.",
  unknown_product: "فيه منتج اتشال من المنيو. حدّث الصفحة.",
  empty_order: "السلة فاضية.",
  paid_needs_method: "اختار طريقة الدفع.",
  invalid_transition: "الخطوة دي مش مسموحة دلوقتي.",
  deliver_requires_payment: "لازم الطلب يتدفع قبل التسليم.",
  cancel_requires_reason: "اكتب سبب الإلغاء.",
  runner_cannot_cancel_paid: "الطلب مدفوع. المدير بس يلغيه.",
  order_closed: "الطلب اتقفل خلاص.",
  kitchen_forbidden: "المطبخ ما يقدرش يعمل كده.",
  // أكواد دفتر الدفعات
  already_paid: "الطلب مدفوع من قبل. حدّث الصفحة.",
  payment_mismatch: "المبلغ ما يطابق إجمالي الطلب. حدّث الصفحة وجرّب مرة ثانية.",
  unknown_bank: "الحساب البنكي هذا غير موجود. اختر حساب ثاني.",
  invalid_qty: "الكمية لازم تكون من 1 إلى 99.",
  not_paid: "الطلب ما هو مدفوع. حدّث الصفحة.",
  reason_required: "اكتب سبب التغيير.",
  refund_choice_required: "حدّد أول: رجّعت الفلوس للعميل أو لا؟",
  invalid_phone: "رقم الجوال غير صحيح.",
  shift_required: "ابدأ الوردية أول عشان الكاش ينحسب.",
  not_delivered: "الطلب ما تسلّم بعد. استخدم «إلغاء».",
};
const orderError = (msg: string) => Object.entries(ORDER_ERRORS).find(([k]) => msg.includes(k))?.[1] ?? "حصلت مشكلة. جرّب تاني";
const fail = (msg: string): ActionResult => ({ error: orderError(msg), code: msg.includes("shift_required") ? "shift_required" : undefined });

/** طلب جديد. الـ id من الجهاز، فلو اتبعت مرتين ما يتكررش. */
export async function placeOrder(slug: string, input: unknown): Promise<ActionResult & { retry?: boolean; number?: number; total?: number }> {
  const m = await member(slug);
  // retry: الطلب يفضل محفوظ على الجهاز ويترفع بعد ما يسجّل دخوله
  if (!m) return { error: "سجّل دخولك تاني عشان الطلب يترفع", retry: true };
  const p = orderSchema.safeParse(input);
  if (!p.success) return { error: firstError(p.error) };
  const o = p.data;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("place_order", {
    p_tenant: m.tenant.id,
    p_order: {
      id: o.id,
      truck_id: o.truckId,
      plate: o.plate ?? "",
      car_type: o.carType ?? "",
      car_color: o.carColor ?? "",
      phone: o.phone ?? "",
      note: o.note ?? "",
      payment_method: o.paymentMethod,
      paid: o.paymentMethod !== "later",
      bank_account_id: o.paymentMethod === "transfer" ? o.bankAccountId : "",
      device_created_at: o.deviceCreatedAt ?? new Date().toISOString(),
      sent_at: o.sentAt ?? "",
      menu_at: o.menuAt ?? "",
      client_total: o.clientTotal ?? "",
      offline: o.offline ?? false,
      device_id: o.deviceId ?? "",
      device_seq: o.deviceSeq ?? "",
      items: o.items.map((i) => ({ product_id: i.productId, qty: i.qty, sugar: i.sugar ?? "", note: i.note ?? "" })),
    },
  });
  if (error) {
    // غلط معروف (منتج اتشال، اشتراك متوقف…) يتعرض للموظف. أي غلط تاني غالباً مؤقت فنحاول تاني
    const known = Object.keys(ORDER_ERRORS).some((k) => error.message.includes(k));
    return known ? fail(error.message) : { error: "السيرفر مش بيرد. هنحاول تاني", retry: true };
  }
  const row = data as { number: number; total: number } | null;
  return { ok: true, number: row?.number, total: Number(row?.total ?? 0) };
}

export type CustomerInfo = {
  id: string; plate: string; car_type: string | null; car_color: string | null; phone: string | null; phone_hint?: string | null;
  orders_count: number; total_paid: number; last_order_at: string | null;
  last_items: { product_id: string; name: string; qty: number; sugar: string | null; note: string | null }[];
};

export async function lookupCustomer(slug: string, plate: string): Promise<CustomerInfo | null> {
  const m = await member(slug);
  const clean = plate.replace(/\s+/g, "");
  if (!m || clean.length < 3) return null;
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("customer_lookup", { p_tenant: m.tenant.id, p_plate: plate });
  return (data as CustomerInfo | null) ?? null;
}

/** نسخة من آخر العملاء للجهاز، عشان البحث باللوحة يشتغل بدون نت */
export async function customersSnapshot(slug: string): Promise<CustomerInfo[] | null> {
  const m = await member(slug);
  if (!m) return null;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("customers_snapshot", { p_tenant: m.tenant.id, p_limit: 300 });
  if (error) return null;
  return (data as CustomerInfo[] | null) ?? [];
}

// ---------- حالة الطلب ----------
export async function advanceOrder(slug: string, id: string, to: "preparing" | "ready" | "delivered"): Promise<ActionResult> {
  const m = await member(slug);
  if (!m) return { error: "سجّل دخولك تاني" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("advance_order", { p_order: id, p_to: to });
  if (error) return { error: orderError(error.message) };
  refresh();
  return { ok: true };
}

/** دفع الطلب كله. المبلغ من السيرفر، وpaymentId من الجهاز عشان دوستين ورا بعض ما يتسجلوش مرتين */
export async function payOrder(slug: string, id: string, paymentId: string, method: PaymentMethod, bankAccountId: string | null): Promise<ActionResult> {
  const m = await member(slug);
  if (!m) return { error: "سجّل دخولك تاني" };
  if (!PAYMENT_METHODS.includes(method) || method === "later") return { error: "اختار طريقة الدفع" };
  if (method === "transfer" && !bankAccountId) return { error: "اختار الحساب اللي اتحوّل عليه" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("pay_order", {
    p_order: id,
    p_parts: [{ id: paymentId, method, bank_account_id: method === "transfer" ? bankAccountId : null }],
  });
  if (error) return fail(error.message);
  refresh();
  return { ok: true };
}

/**
 * إلغاء الطلب. لو الطلب مدفوع: المدير بس، ولازم يقول لو الفلوس اترجعت للعميل
 * (refunded = true ← «اترجّع» وتتشال من سجل العميل، false ← تفضل محسوبة).
 */
export async function cancelOrder(slug: string, id: string, reason: string, refunded: boolean | null = null): Promise<ActionResult> {
  const m = await member(slug);
  if (!m) return { error: "سجّل دخولك تاني" };
  const r = reason.trim().slice(0, 140);
  if (!r) return { error: "اكتب سبب الإلغاء" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("cancel_order", { p_order: id, p_reason: r, p_refund: refunded });
  if (error) return fail(error.message);
  refresh();
  return { ok: true };
}

/** مرتجع بعد التسليم (المدير): المبلغ كله بنفس طرق الدفع، والطلب يفضل متسلّم */
export async function refundOrder(slug: string, id: string, reason: string): Promise<ActionResult> {
  const m = await member(slug);
  if (!m || !isManager(m.role)) return { error: "المدير بس يرجّع الفلوس" };
  const r = reason.trim().slice(0, 140);
  if (!r) return { error: "اكتب سبب المرتجع" };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("refund_order", { p_order: id, p_reason: r });
  if (error) return fail(error.message);
  refresh();
  return { ok: true };
}

/** طلب اترفض رفعه من الجهاز: بيتحفظ عند المدير بمحتواه، وبعدها بس يتشال من الجهاز */
export async function reportRejected(slug: string, input: unknown, reason: string): Promise<{ ok?: boolean }> {
  const m = await member(slug);
  const p = rejectedSchema.safeParse(input);
  if (!m || !p.success) return {};
  const o = p.data;
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("report_rejected", {
    p_tenant: m.tenant.id,
    p_reason: reason.slice(0, 200),
    p_order: {
      id: o.id, truck_id: o.truckId, label: o.label, count: o.count, client_total: o.clientTotal, payment_method: o.paymentMethod,
      plate: o.plate, car_type: o.carType, car_color: o.carColor, phone: o.phone, device_created_at: o.deviceCreatedAt,
      device_id: o.deviceId, device_seq: o.deviceSeq, items: o.items?.map((i) => ({ product_id: i.productId, qty: i.qty })),
    },
  });
  return error ? {} : { ok: true };
}

// ---------- الحسابات البنكية (المالك والأدمن) ----------
export async function saveBankAccount(slug: string, input: unknown): Promise<ActionResult> {
  const m = await member(slug);
  if (!m || !isManager(m.role)) return { error: "المالك أو الأدمن بس" };
  const p = bankAccountSchema.safeParse(input);
  if (!p.success) return { error: firstError(p.error) };
  const supabase = await supabaseServer();
  const { count } = await supabase.from("bank_accounts").select("id", { count: "exact", head: true });
  const { error } = await supabase.from("bank_accounts").insert({ tenant_id: m.tenant.id, ...p.data, is_default: !count });
  if (error) return { error: "ما قدرنا نحفظ الحساب" };
  refresh();
  return { ok: true };
}

export async function deleteBankAccount(slug: string, id: string): Promise<ActionResult> {
  const m = await member(slug);
  if (!m || !isManager(m.role)) return { error: "المالك أو الأدمن بس" };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("bank_accounts").delete().eq("id", id).eq("tenant_id", m.tenant.id);
  if (error) return { error: "الحساب ده عليه طلبات، فما ينفع يتحذف" };
  refresh();
  return { ok: true };
}
