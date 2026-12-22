"use server";

import { refresh } from "next/cache";
import type { ZodType } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { currentMember, isManager } from "@/lib/session";
import { firstError, stockBuySchema, stockCountSchema, stockItemSchema, stockWasteSchema } from "@/lib/validation";
import { errorText, LOGIN_TEXT } from "@/lib/errors";

export type StockResult = { ok?: boolean; error?: string };

/** كل حركة: الداخل من نفس العربة ← الأرقام صحيحة ← الداتابيز تقرر. الرد ما فيه المتوقع ولا الفرق */
async function run<T>(slug: string, schema: ZodType<T>, input: unknown, managerOnly: boolean, call: (v: T, tenant: string) => [fn: string, args: Record<string, unknown>]): Promise<StockResult> {
  const m = (await currentMember())?.member;
  if (!m || m.tenant.slug !== slug) return { error: LOGIN_TEXT };
  if (managerOnly && !isManager(m.role)) return { error: errorText("forbidden") };
  const p = schema.safeParse(input);
  if (!p.success) return { error: firstError(p.error) };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc(...call(p.data, m.tenant.id));
  if (error) return { error: errorText(error.message) };
  refresh();
  return { ok: true };
}

export async function saveStockItem(slug: string, input: unknown): Promise<StockResult> {
  return run(slug, stockItemSchema, input, true, (v, tenant) => ["save_stock_item", {
    p_tenant: tenant,
    p_item: { id: v.id, name: v.name, pack_size: v.packSize, pack_price: v.packPrice, low_at: v.lowAt, usage: v.usage.map((u) => ({ product_id: u.productId, option_id: u.optionId, qty: u.qty, instead_of: u.instead })) },
  }]);
}

export async function setStockActive(slug: string, id: string, active: boolean): Promise<StockResult> {
  const m = (await currentMember())?.member;
  if (!m || m.tenant.slug !== slug) return { error: LOGIN_TEXT };
  if (!isManager(m.role)) return { error: errorText("forbidden") };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_stock_active", { p_item: id, p_active: active });
  if (error) return { error: errorText(error.message) };
  refresh();
  return { ok: true };
}

export async function buyStock(slug: string, input: unknown): Promise<StockResult> {
  return run(slug, stockBuySchema, input, false, (v) => ["buy_stock", { p_id: v.id, p_truck: v.truckId, p_item: v.itemId, p_packs: v.packs, p_amount: v.amount, p_drawer: v.drawer }]);
}

export async function wasteStock(slug: string, input: unknown): Promise<StockResult> {
  return run(slug, stockWasteSchema, input, false, (v) => ["waste_stock", { p_id: v.id, p_truck: v.truckId, p_item: v.itemId, p_qty: v.qty, p_reason: v.reason }]);
}

export async function countStock(slug: string, input: unknown): Promise<StockResult> {
  return run(slug, stockCountSchema, input, false, (v) => ["count_stock", { p_id: v.id, p_truck: v.truckId, p_lines: v.lines.map((l) => ({ item_id: l.itemId, packs: l.packs, units: l.units })) }]);
}
