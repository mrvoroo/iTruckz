import { randomUUID } from "node:crypto";
import { test, expect, rpc, rows, signInToken } from "./world.mjs";

// دفتر مستقل بالهللة: نفس نداءات الشاشات بحسابات الموظفين، وكل رقم في التقرير والدرج بيتقارن بعدد محسوب هنا.
// بذرة معينة: LEDGER_SEED=123
const h = (v) => Math.round(Number(v) * 100), sar = (x) => (x / 100).toFixed(2);
const SEED = Number(process.env.LEDGER_SEED ?? Date.now() % 1e6);
const BUN = "برجر لحم"; // الصنف اللي بينقص بضاعة: حبة خبز لكل واحد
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

  const patch = (path, body) => fetch(`${process.env.API_URL}/rest/v1/${path}`, { method: "PATCH", headers: { apikey: process.env.ANON_KEY, authorization: `Bearer ${t.token}`, "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => expect(r.ok).toBe(true));
  const post = (path, body) => fetch(`${process.env.API_URL}/rest/v1/${path}`, { method: "POST", headers: { apikey: process.env.ANON_KEY, authorization: `Bearer ${t.token}`, "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => expect(r.ok).toBe(true));
  await post("bank_accounts", { tenant_id: t.tenant, label: "الراجحي", account: "SA0000001234", is_default: true });
  const [{ id: bank }] = await rows(`bank_accounts?tenant_id=eq.${t.tenant}&select=id`, t.token);
  const bun = await rpc("save_stock_item", { p_tenant: t.tenant, p_item: { name: "خبز", unit: "حبة", pack_size: 10, usage: [{ product_id: ids[BUN], qty: 1 }] } }, t.token);
  await rpc("count_stock", { p_id: randomUUID(), p_truck: t.truck, p_lines: [{ item_id: bun, packs: 50, units: 0 }] }, t.token);

  let stock = 500, taxed = false;
  const L = { vat: 0, revenue: 0, refunds: 0, cost: 0, waste: 0, discounts: 0, expenses: 0, sold: 0, cash: 0, card: 0, transfer: 0 };
  let opening = 20000;
  const alerts = [];
  for (let day = 0; day < 7; day++) {
    const cardBefore = L.card;
    if (day === 3) { await patch(`tenants?id=eq.${t.tenant}`, { vat_number: "300000000000003" }); taxed = true; } // سجّل في الضريبة في النص: القديم ما يتغيرش
    const shift = await rpc("open_shift", { p_tenant: t.tenant, p_truck: t.truck, p_opening: sar(opening) }, seller);
    let drawer = opening;
    const take = (parts, sign = 1) => parts.forEach(([m, a]) => { L[m] += sign * a; if (m === "cash") drawer += sign * a; });
    for (let n = 0; n < 9; n++) {
      const lines = [...new Set([rnd(5), rnd(5), rnd(5)])].map((i) => ({ m: MENU[i], q: 1 + rnd(4) }));
      const pct = rnd(3) === 0 ? 1 + rnd(10) : 0, later = rnd(3) === 0, id = randomUUID();
      const sum = (k) => lines.reduce((s, l) => s + l.m[k] * l.q, 0);
      const bill = () => { const sub = sum(1), off = Math.floor((sub * pct + 50) / 100); return { off, total: sub - off, cost: sum(2) }; };
      const split = (total) => { const cut = 1 + rnd(total - 1); return rnd(4) === 0 ? [["cash", cut], [pick(["card", "transfer"]), total - cut]] : [[pick(["cash", "card", "transfer"]), total]]; };
      const wire = (parts) => parts.map(([method, a]) => ({ id: randomUUID(), method, amount: sar(a), ...(method === "transfer" ? { bank_account_id: bank } : {}) }));
      const eat = (m, q) => { if (m[0] === BUN) stock -= q; };
      let now = bill(), parts = later ? [] : split(now.total);
      await rpc("place_order", { p_tenant: t.tenant, p_order: { id, truck_id: t.truck, client_total: sar(now.total), device_created_at: new Date().toISOString(), sent_at: new Date().toISOString(),
        items: lines.map((l) => ({ product_id: ids[l.m[0]], qty: l.q })), ...(pct ? { discount: { kind: "percent", value: pct, reason: "تجربة" } } : {}), parts: wire(parts) } }, seller);
      if (later && rnd(2)) { // تعديل قبل التجهيز: صنف زيادة
        const extra = { m: pick(MENU), q: 1 + rnd(3) }; lines.push(extra);
        await rpc("edit_order", { p_order: id, p_items: [{ id: randomUUID(), product_id: ids[extra.m[0]], qty: extra.q, options: [], note: "" }], p_reason: null }, seller);
      }
      const what = rnd(6); // 0: يتلغى قبل التجهيز، 1: يتلغى بعده، 2: مرتجع، والباقي يكمل
      if (later && what === 0) { await rpc("cancel_order", { p_order: id, p_reason: "تجربة", p_refund: false }, seller); continue; }
      await rpc("advance_order", { p_order: id, p_to: "preparing" }, kitchen);
      lines.forEach((l) => eat(l.m, l.q));
      if (later && lines[0].q > 1 && rnd(2)) { // تعديل بعد التجهيز: حبة انشالت = هدر
        const its = await rows(`order_items?order_id=eq.${id}&name=eq.${encodeURIComponent(lines[0].m[0])}&qty=eq.${lines[0].q}&select=id&limit=1`, t.token);
        await rpc("edit_order", { p_order: id, p_items: [{ item_id: its[0].id, qty: lines[0].q - 1 }], p_reason: "تجربة" }, seller);
        lines[0].q--; L.waste += lines[0].m[2];
      }
      now = bill();
      if (later && what === 1) { await rpc("cancel_order", { p_order: id, p_reason: "تجربة", p_refund: false }, seller); L.waste += now.cost; continue; }
      if (later) { parts = split(now.total); await rpc("pay_order", { p_order: id, p_parts: wire(parts) }, seller); }
      const vat = taxed ? Math.round(now.total * 15 / 115) : 0;
      take(parts); L.revenue += now.total; L.cost += now.cost; L.discounts += now.off; L.vat += vat; L.sold++;
      await rpc("advance_order", { p_order: id, p_to: "ready" }, kitchen);
      await rpc("advance_order", { p_order: id, p_to: "delivered" }, seller);
      if (what === 2) {
        await rpc("refund_order", { p_order: id, p_reason: "تجربة" }, manager);
        take(parts, -1); L.revenue -= now.total; L.refunds += now.total; L.vat -= vat;
        L.cost -= now.cost; L.waste += now.cost; L.discounts -= now.off; // الأكل راح والفلوس رجعت: تكلفته هدر، وخصمه ما اتعطاش
      }
    }
    // شراء بضاعة من الدرج: ينقص الدرج ويزوّد الرصيد، ومش مصروف في الربح
    if (drawer > 3000) { await rpc("buy_stock", { p_id: randomUUID(), p_truck: t.truck, p_item: bun, p_packs: 2, p_amount: "12.35", p_drawer: true, p_note: null }, seller); drawer -= 1235; stock += 20; }
    await rpc("waste_stock", { p_id: randomUUID(), p_truck: t.truck, p_item: bun, p_qty: 1, p_reason: "خرب" }, seller); stock--;
    const spent = Math.min(drawer, 100 + rnd(3000));
    await rpc("add_cash_movement", { p_shift: shift.id, p_kind: "expense", p_amount: sar(spent), p_category: "supplies", p_note: "تجربة" }, seller);
    drawer -= spent; L.expenses += spent;
    const gap = pick([0, 0, -500, 700]), counted = Math.max(0, drawer + gap);
    // جهاز الشبكة: مرة مطابق، ومرة ناقص (كاش اتسجل شبكة)، ومرة زايد، ومرة ما اتكتبش
    const net = L.card - cardBefore, off = pick([0, -1500, 900, null]), machine = off === null ? null : Math.max(0, net + off);
    if (machine === null ? net >= 100 : Math.abs(machine - net) >= 100) alerts.push(machine === null ? "card_uncounted" : machine < net ? "card_short" : "card_over");
    const closed = await rpc("close_shift", { p_shift: shift.id, p_counted: sar(counted), p_note: null, p_card: machine === null ? null : sar(machine) }, seller);
    expect([h(closed.expected_cash), h(closed.difference)], `وردية ${day + 1}: المفروض والفرق`).toEqual([drawer, counted - drawer]);
    const seen = await rpc("shift_summary", { p_shift: shift.id }, manager), diff = seen.corrected_card_difference;
    expect([h(seen.corrected_card), diff === null ? null : h(diff)], `وردية ${day + 1}: الشبكة وفرقها`).toEqual([net, machine === null ? null : machine - net]);
    opening = counted;
  }
  const [{ business_day: d }] = await rows(`orders?tenant_id=eq.${t.tenant}&select=business_day&order=business_day.desc&limit=1`, t.token);
  const [{ business_day: from }] = await rows(`orders?tenant_id=eq.${t.tenant}&select=business_day&order=business_day&limit=1`, t.token);
  const r = await rpc("profit_report", { p_tenant: t.tenant, p_from: from, p_to: d }, t.token);
  const got = { ...Object.fromEntries(["revenue", "refunds", "cost", "waste", "discounts", "expenses", "vat", "net"].map((k) => [k, h(r[k])])), sold: r.sold, cash: h(r.by_method.cash ?? 0), card: h(r.by_method.card ?? 0), transfer: h(r.by_method.transfer ?? 0) };
  expect(got).toEqual({ ...L, net: L.revenue - L.vat - L.cost - L.waste - L.expenses });
  expect(h(r.transfers.reduce((s, b) => s + Number(b.total), 0)), "تحويلات البنك").toBe(L.transfer);
  const { items } = await rpc("stock_overview", { p_tenant: t.tenant, p_truck: t.truck }, t.token);
  expect(items[0].balance, "رصيد الخبز").toBe(stock);
  expect((await rows(`alerts?tenant_id=eq.${t.tenant}&kind=like.card_*&select=kind`, t.token)).map((a) => a.kind).sort(), "تنبيهات الشبكة").toEqual(alerts.sort());
});
