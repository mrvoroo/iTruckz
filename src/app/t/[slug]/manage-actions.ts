"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { FIRST_STEPS_COOKIE } from "@/lib/first-steps";
import { currentMember, isManager } from "@/lib/session";
import { errorText } from "@/lib/errors";
import { BUSINESS_TYPES, productSchema, optionGroupSchema, categoryNameSchema, truckNameSchema, firstError } from "@/lib/validation";

export type ActionResult = { ok?: boolean; error?: string };

async function manager(slug: string, ownerOnly = false) {
  const me = await currentMember();
  const m = me?.member;
  if (!m || m.tenant.slug !== slug || !isManager(m.role) || (ownerOnly && m.role !== "owner")) return null;
  return m;
}

const done = (error?: { message: string } | null, msg = "ما قدرنا نحفظ. جرّب مرة ثانية."): ActionResult => {
  if (error) return { error: errorText(error.message, msg) };
  refresh();
  return { ok: true };
};

// ---------- المنتجات ----------
export async function saveProduct(slug: string, input: unknown): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يعدّل المنيو" };
  const p = productSchema.safeParse(input);
  if (!p.success) return { error: firstError(p.error) };
  const v = p.data;
  const row = { name: v.name, price: v.price, cost: v.cost, category_id: v.categoryId, active: v.active };
  const supabase = await supabaseServer();
  const id = v.id ?? crypto.randomUUID();
  const { error } = v.id
    ? await supabase.from("products").update(row).eq("id", id).eq("tenant_id", m.tenant.id)
    : await supabase.from("products").insert({ ...row, id, tenant_id: m.tenant.id, sort: Date.now() % 1_000_000 });
  if (error || !v.groupIds) return done(error);
  return done((await supabase.rpc("set_product_groups", { p_product: id, p_groups: v.groupIds })).error, "انحفظ المنتج، بس اختياراته ما انحفظت. جرّب مرة ثانية");
}

export async function setProductActive(slug: string, id: string, active: boolean): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يعدّل المنيو" };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("products").update({ active }).eq("id", id).eq("tenant_id", m.tenant.id);
  return done(error);
}

export async function deleteProduct(slug: string, id: string): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يعدّل المنيو" };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("products").delete().eq("id", id).eq("tenant_id", m.tenant.id);
  // المنتج اللي اتباع قبل كده ما ينحذفش (عشان التقارير)، يتوقف بدل كده
  return done(error, "المنتج انباع من قبل، فما ينحذف. أوقفه من الزر اللي جنبه.");
}

// ---------- أول مرة ----------
/** ينزّل منيو جاهز بأسعار مثال (لو المنيو فاضي بس) */
export async function loadReadyMenu(slug: string, type: string): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يعدّل المنيو" };
  if (!(BUSINESS_TYPES as readonly string[]).includes(type)) return { error: errorText("unknown_menu") };
  const supabase = await supabaseServer();
  return done((await supabase.rpc("use_ready_menu", { p_tenant: m.tenant.id, p_type: type })).error, "ما قدرنا ننزّل المنيو. جرّب مرة ثانية.");
}

/** «الأسعار صحيحة»: يشيل علامة «سعر مثال» من غير ما يغيّر أي سعر */
export async function confirmPrices(slug: string): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يعدّل المنيو" };
  const supabase = await supabaseServer();
  return done((await supabase.rpc("confirm_sample_prices", { p_tenant: m.tenant.id })).error);
}

/** يقفل كارت «ابدأ من هنا» على هذا الجهاز */
export async function closeFirstSteps(slug: string): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return {};
  (await cookies()).set(FIRST_STEPS_COOKIE, m.tenant.id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 400 * 24 * 60 * 60 });
  return done();
}

// ---------- الأحجام والإضافات ----------
export async function saveOptionGroup(slug: string, input: unknown): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return { error: "المدير بس يعدّل المنيو" };
  const p = optionGroupSchema.safeParse(input);
  if (!p.success) return { error: firstError(p.error) };
  const g = p.data;
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_option_group", {
    p_tenant: m.tenant.id,
    p_group: { id: g.id, name: g.name, min_pick: g.min, max_pick: g.max, ask: g.ask, options: g.options, products: g.productIds },
  });
  return done(error, "ما قدرنا نحفظ المجموعة. جرّب مرة ثانية.");
}

export async function deleteOptionGroup(slug: string, id: string): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return { error: "المدير بس يعدّل المنيو" };
  const supabase = await supabaseServer();
  return done((await supabase.rpc("delete_option_group", { p_group: id })).error);
}

// ---------- التصنيفات ----------
export async function saveCategory(slug: string, id: string | null, name: string): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يعدّل المنيو" };
  const n = categoryNameSchema.safeParse(name);
  if (!n.success) return { error: firstError(n.error) };
  const supabase = await supabaseServer();
  if (id) return done((await supabase.from("categories").update({ name: n.data }).eq("id", id).eq("tenant_id", m.tenant.id)).error);
  const { data: last } = await supabase.from("categories").select("sort").order("sort", { ascending: false }).limit(1).maybeSingle();
  return done((await supabase.from("categories").insert({ tenant_id: m.tenant.id, name: n.data, sort: (last?.sort ?? 0) + 1 })).error);
}

export async function moveCategory(slug: string, id: string, dir: -1 | 1): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يعدّل المنيو" };
  const supabase = await supabaseServer();
  const { data: cats } = await supabase.from("categories").select("id, sort").order("sort").order("name");
  const list = cats ?? [];
  const i = list.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  for (const [k, c] of list.entries()) {
    const { error } = await supabase.from("categories").update({ sort: k + 1 }).eq("id", c.id);
    if (error) return done(error);
  }
  return done(null);
}

export async function deleteCategory(slug: string, id: string): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يعدّل المنيو" };
  const supabase = await supabaseServer();
  return done((await supabase.from("categories").delete().eq("id", id).eq("tenant_id", m.tenant.id)).error);
}

// ---------- العربات (المالك بس) ----------
export async function addTruck(slug: string, name: string): Promise<ActionResult> {
  const m = await manager(slug, true);
  if (!m) return { error: "المالك بس يضيف عربات" };
  const n = truckNameSchema.safeParse(name);
  if (!n.success) return { error: firstError(n.error) };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("trucks").insert({ tenant_id: m.tenant.id, name: n.data });
  return done(error);
}

export async function renameTruck(slug: string, id: string, name: string): Promise<ActionResult> {
  const m = await manager(slug, true);
  if (!m) return { error: "المالك بس يعدّل العربات" };
  const n = truckNameSchema.safeParse(name);
  if (!n.success) return { error: firstError(n.error) };
  const supabase = await supabaseServer();
  return done((await supabase.from("trucks").update({ name: n.data }).eq("id", id).eq("tenant_id", m.tenant.id)).error);
}

export async function setTruckActive(slug: string, id: string, active: boolean): Promise<ActionResult> {
  const m = await manager(slug, true);
  if (!m) return { error: "المالك بس يوقف العربات" };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("trucks").update({ active }).eq("id", id).eq("tenant_id", m.tenant.id);
  return done(error);
}

export async function setStaffTruck(slug: string, membershipId: string, truckId: string): Promise<ActionResult> {
  const m = await manager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يغيّر عربة الموظف" };
  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("memberships")
    .update({ truck_id: truckId })
    .eq("id", membershipId)
    .eq("tenant_id", m.tenant.id)
    .in("role", ["runner", "kitchen"]);
  return done(error);
}
