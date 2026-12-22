import "server-only";
import { supabaseServer } from "@/lib/supabase/server";
import type { MenuCategory, MenuGroup, MenuProduct } from "@/lib/menu";

/** منيو البيع: المنتجات الشغّالة باختياراتها. today = يوم العربة (عشان «خلص») */
export async function loadMenu(today: string): Promise<{ categories: MenuCategory[]; products: MenuProduct[] }> {
  const supabase = await supabaseServer();
  const [{ data: cats }, { data: rows }, { data: groups }, { data: options }, { data: links }] = await Promise.all([
    supabase.from("categories").select("id, name").order("sort").order("name"),
    supabase.from("products").select("id, name, price, category_id, sold_out_on").eq("active", true).order("sort").order("name"),
    supabase.from("option_groups").select("id, name, min_pick, max_pick, ask").eq("active", true),
    supabase.from("options").select("id, group_id, name, price").eq("active", true).order("sort").order("id"),
    supabase.from("product_option_groups").select("product_id, group_id").order("sort"),
  ]);
  const byId = new Map((groups ?? []).map((g): [string, MenuGroup] => [g.id, {
    id: g.id, name: g.name, min: g.min_pick, max: g.max_pick, ask: g.ask,
    options: (options ?? []).filter((o) => o.group_id === g.id).map((o) => ({ id: o.id, name: o.name, price: Number(o.price) })),
  }]));
  const products = (rows ?? []).map((p): MenuProduct => ({
    id: p.id, name: p.name, price: Number(p.price), categoryId: p.category_id, soldOut: p.sold_out_on === today,
    groups: (links ?? []).filter((l) => l.product_id === p.id).flatMap((l) => byId.get(l.group_id) ?? []),
  }));
  return { categories: (cats ?? []).filter((c) => products.some((p) => p.categoryId === c.id)), products };
}
