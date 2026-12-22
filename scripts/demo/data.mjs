// بيانات تجربة وهمية بالكامل: عربة كرك بمنيو وإضافات وموظفين وشغل 45 يوم
import { createHash, createHmac, randomBytes } from "node:crypto";

export const PEPPER = "demo-only-pepper-demo-only-pepper-demo-only"; // للتجربة على الجهاز بس
export const PIN = "1234";
const SLUG = "karak-demo";
const PRODUCTS = [["كرك", 5, 1.2], ["كرك زعفران", 7, 1.8], ["شاي أحمر", 3, 0.6], ["قهوة عربية", 8, 2.5], ["لاتيه", 14, 4.2], ["برجر لحم", 24, 11], ["بطاطس", 9, 2.8], ["موية", 2, 0.5]];

export function api(keys) {
  const call = async (path, { token = keys.SERVICE_ROLE_KEY, method = "POST", body, prefer } = {}) => {
    const headers = { apikey: token === keys.SERVICE_ROLE_KEY ? token : keys.ANON_KEY, authorization: `Bearer ${token}`, "content-type": "application/json", ...(prefer ? { prefer } : {}) };
    const r = await fetch(keys.API_URL + path, { method, headers, body: body && JSON.stringify(body) });
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${text}`);
    return text ? JSON.parse(text) : null;
  };
  return {
    call,
    rows: (query, token) => call(`/rest/v1/${query}`, { method: "GET", token }),
    insert: (table, body, token) => call(`/rest/v1/${table}`, { body, token, prefer: "return=representation" }),
    signIn: (u) => call("/auth/v1/token?grant_type=password", { token: keys.ANON_KEY, body: { email: u.email, password: u.password } }),
  };
}

export async function seed(keys, sql, historySql) {
  const { call, rows, insert, signIn } = api(keys);
  // لو تجربة قبل كده وقفت في النص
  sql(`delete from public.tenants where slug = '${SLUG}'; delete from auth.users where email like '%@demo.local';`);
  const user = async (name) => {
    const u = { email: `${name}@demo.local`, password: randomBytes(16).toString("hex") };
    return { ...u, id: (await call("/auth/v1/admin/users", { body: { ...u, email_confirm: true } })).id };
  };

  const owner = await user("owner"), token = (await signIn(owner)).access_token;
  await call("/rest/v1/rpc/create_tenant", { token, body: { p_name: "كرك التجربة", p_slug: SLUG, p_business_type: "tea_karak", p_display_name: "المالك", p_city: "الرياض" } });
  const [{ id: tenant }] = await rows(`tenants?slug=eq.${SLUG}&select=id`, token);
  const [{ id: truck }] = await rows(`trucks?tenant_id=eq.${tenant}&select=id`, token);
  // التسجيل بيحط منيو جاهز فيه «كرك» برضه: نشيله، عشان ما يبقاش فيه صنفين بنفس الاسم وسعرين
  sql(`delete from public.products where tenant_id = '${tenant}'; delete from public.categories where tenant_id = '${tenant}';`);
  await call("/rest/v1/products", { token, prefer: "return=minimal", body: PRODUCTS.map(([name, price, cost], sort) => ({ tenant_id: tenant, name, price, cost, sort })) });
  const menu = await rows(`products?tenant_id=eq.${tenant}&select=id,name`, token);
  if (menu.length !== PRODUCTS.length) throw new Error(`المنيو فيه ${menu.length} صنف بدل ${PRODUCTS.length}`);
  const ids = Object.fromEntries(menu.map((p) => [p.name, p.id]));
  const group = (g, products) => call("/rest/v1/rpc/save_option_group", { token, body: { p_tenant: tenant, p_group: { ...g, products: products.map((n) => ids[n]) } } });
  await group({ name: "الحجم", min_pick: 1, max_pick: 1, options: [{ name: "وسط", price: 0, cost: 0 }, { name: "كبير", price: 3, cost: 0.8 }] }, ["كرك", "كرك زعفران", "لاتيه"]);
  await group({ name: "إضافات", min_pick: 0, max_pick: 2, options: [{ name: "جبن", price: 3, cost: 1 }, { name: "لحم زيادة", price: 8, cost: 4 }] }, ["برجر لحم"]);

  for (const [key, role, name] of [["manager", "admin", "ريم"], ["seller", "runner", "سالم"], ["kitchen", "kitchen", "ماجد"]]) {
    const u = await user(key);
    await call(`/auth/v1/admin/users/${u.id}`, { method: "PUT", body: { password: createHmac("sha256", PEPPER).update(`${u.id}:${PIN}`).digest("hex") } }); // زي src/lib/pin.ts
    await insert("memberships", { tenant_id: tenant, user_id: u.id, display_name: name, role, truck_id: role === "admin" ? null : truck }, token);
  }
  const device = randomBytes(32).toString("base64url");
  await insert("devices?select=id", { tenant_id: tenant, truck_id: truck, name: "جهاز التجربة", token_hash: createHash("sha256").update(device).digest("hex") }, token);

  const developer = await user("developer");
  sql(`create schema if not exists tests;\n${historySql}\nbegin; select tests.seed_history('${tenant}', 45, 40); commit;\ndrop schema tests cascade;\ninsert into public.platform_admins (user_id) values ('${developer.id}');`);
  return { slug: SLUG, name: "كرك التجربة", owner, developer, device };
}
