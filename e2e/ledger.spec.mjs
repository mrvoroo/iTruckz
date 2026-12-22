import { randomUUID } from "node:crypto";
import { test, expect, rpc, rows, signInToken } from "./world.mjs";

// دفتر مستقل بالهللة: نفس نداءات الشاشات بحسابات الموظفين، وكل رقم في التقرير والدرج بيتقارن بعدد محسوب هنا.
// بذرة معينة: LEDGER_SEED=123
const h = (v) => Math.round(Number(v) * 100), sar = (x) => (x / 100).toFixed(2);
const SEED = Number(process.env.LEDGER_SEED ?? Date.now() % 1e6);
const MENU = [["كرك", 500, 125], ["قهوة عربية", 850, 235], ["برجر لحم", 2400, 1100], ["بطاطس", 900, 280], ["موية", 200, 50]];

test("دفتر مستقل: 7 ورديات عشوائية، والدرج والتقرير بالهللة", async ({ t }) => {
  test.setTimeout(120_000);
  console.log("بذرة الدفتر", SEED);
  let x = SEED + 1;
  const rnd = (n) => { x = (x * 48271) % 2147483647; return x % n; };
  const pick = (a) => a[rnd(a.length)];
  const seller = await signInToken(t.staff.runner), kitchen = await signInToken(t.staff.kitchen), manager = await signInToken(t.staff.admin);
  await fetch(`${process.env.API_URL}/rest/v1/products`, { method: "POST", headers: { apikey: process.env.ANON_KEY, authorization: `Bearer ${t.token}`, "content-type": "application/json" },
    body: JSON.stringify(MENU.map(([name, price, cost], sort) => ({ tenant_id: t.tenant, name, price: sar(price), cost: sar(cost), sort }))) }).then((r) => expect(r.ok).toBe(true));
  const ids = Object.fromEntries((await rows(`products?tenant_id=eq.${t.tenant}&select=id,name`, t.token)).map((p) => [p.name, p.id]));

  const L = { revenue: 0, refunds: 0, cost: 0, waste: 0, discounts: 0, expenses: 0, sold: 0, cash: 0, card: 0 };
  let opening = 20000;
  for (let day = 0; day < 7; day++) {
    const shift = await rpc("open_shift", { p_tenant: t.tenant, p_truck: t.truck, p_opening: sar(opening) }, seller);
    let drawer = opening;
    const take = (parts, sign = 1) => parts.forEach(([m, a]) => { L[m] += sign * a; if (m === "cash") drawer += sign * a; });
    for (let n = 0; n < 9; n++) {
      const items = [...new Set([rnd(5), rnd(5), rnd(5)])].map((i) => [MENU[i], 1 + rnd(4)]);
      const sub = items.reduce((s, [m, q]) => s + m[1] * q, 0), cost = items.reduce((s, [m, q]) => s + m[2] * q, 0);
      const pct = rnd(3) === 0 ? 1 + rnd(10) : 0, off = Math.floor((sub * pct + 50) / 100), total = sub - off;
      const later = rnd(3) === 0, cut = 1 + rnd(total - 1), first = pick(["cash", "card"]);
      const parts = rnd(4) === 0 ? [["cash", cut], ["card", total - cut]] : [[first, total]];
      const body = parts.map(([method, a]) => ({ id: randomUUID(), method, amount: sar(a) }));
      const id = randomUUID();
      await rpc("place_order", { p_tenant: t.tenant, p_order: { id, truck_id: t.truck, client_total: sar(total), device_created_at: new Date().toISOString(), sent_at: new Date().toISOString(),
        items: items.map(([m, qty]) => ({ product_id: ids[m[0]], qty })), ...(pct ? { discount: { kind: "percent", value: pct, reason: "تجربة" } } : {}), parts: later ? [] : body } }, seller);
      const what = rnd(6); // 0: يتلغى قبل التجهيز، 1: يتلغى بعده، 2: مرتجع، والباقي يكمل
      if (later && what === 0) { await rpc("cancel_order", { p_order: id, p_reason: "تجربة", p_refund: false }, seller); continue; }
      await rpc("advance_order", { p_order: id, p_to: "preparing" }, kitchen);
      if (later && what === 1) { await rpc("cancel_order", { p_order: id, p_reason: "تجربة", p_refund: false }, seller); L.waste += cost; continue; }
      if (later) await rpc("pay_order", { p_order: id, p_parts: body }, seller);
      take(parts); L.revenue += total; L.cost += cost; L.discounts += off; L.sold++;
      await rpc("advance_order", { p_order: id, p_to: "ready" }, kitchen);
      await rpc("advance_order", { p_order: id, p_to: "delivered" }, seller);
      if (what === 2) {
        await rpc("refund_order", { p_order: id, p_reason: "تجربة" }, manager);
        take(parts, -1); L.revenue -= total; L.refunds += total;
        L.cost -= cost; L.waste += cost; L.discounts -= off; // الأكل راح والفلوس رجعت: تكلفته هدر، وخصمه ما اتعطاش
      }
    }
    const spent = Math.min(drawer, 100 + rnd(3000));
    await rpc("add_cash_movement", { p_shift: shift.id, p_kind: "expense", p_amount: sar(spent), p_category: "supplies", p_note: "تجربة" }, seller);
    drawer -= spent; L.expenses += spent;
    const gap = pick([0, 0, -500, 700]), counted = Math.max(0, drawer + gap);
    const closed = await rpc("close_shift", { p_shift: shift.id, p_counted: sar(counted), p_note: null }, seller);
    expect([h(closed.expected_cash), h(closed.difference)], `وردية ${day + 1}: المفروض والفرق`).toEqual([drawer, counted - drawer]);
    opening = counted;
  }
  const [{ business_day: d }] = await rows(`orders?tenant_id=eq.${t.tenant}&select=business_day&order=business_day.desc&limit=1`, t.token);
  const [{ business_day: from }] = await rows(`orders?tenant_id=eq.${t.tenant}&select=business_day&order=business_day&limit=1`, t.token);
  const r = await rpc("profit_report", { p_tenant: t.tenant, p_from: from, p_to: d }, t.token);
  const got = { ...Object.fromEntries(["revenue", "refunds", "cost", "waste", "discounts", "expenses", "net"].map((k) => [k, h(r[k])])), sold: r.sold, cash: h(r.by_method.cash ?? 0), card: h(r.by_method.card ?? 0) };
  expect(got).toEqual({ ...L, net: L.revenue - L.cost - L.waste - L.expenses });
});
