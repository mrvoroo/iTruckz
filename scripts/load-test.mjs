// =====================================================================
// اختبار ضغط (W4-06): 20 عربة تطلب في نفس اللحظة، ونقيس الطلب بيوصل المطبخ في قد إيه.
//
// التشغيل (من فولدر المشروع، والمفاتيح في .env.local):
//   node --env-file-if-exists=.env.local scripts/load-test.mjs
//   node --env-file-if-exists=.env.local scripts/load-test.mjs --trucks 20 --rounds 5
//
// بيعمل عميل تجربة مؤقت (عربات + مندوب لكل عربة + مطبخ يسمع)، ويمسحه كله في الآخر.
// النجاح: كل الطلبات اتسجلت، كلها وصلت المطبخ، و95% منها وصلت في أقل من ثانية.
// =====================================================================
import { createClient } from "@supabase/supabase-js";
import { randomUUID, randomBytes } from "node:crypto";

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : def;
};
const TRUCKS = arg("trucks", 20);
const ROUNDS = arg("rounds", 5);
const TARGET_MS = 1000;

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !ANON || !SERVICE) {
  console.error("ناقص متغيرات: NEXT_PUBLIC_SUPABASE_URL و NEXT_PUBLIC_SUPABASE_ANON_KEY و SUPABASE_SERVICE_ROLE_KEY (حطها في .env.local)");
  process.exit(1);
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, SERVICE, opts);
const must = ({ data, error }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};
const pct = (arr, p) => {
  if (!arr.length) return NaN;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const ms = (n) => (Number.isFinite(n) ? `${Math.round(n)}ms` : "-");

const tag = randomBytes(3).toString("hex");
const users = [];
let tenantId = null;

async function makeUser(label, tenant, role, truckId) {
  const email = `load.${tag}.${label}@staff.itruckz.invalid`;
  const password = randomBytes(18).toString("base64url");
  const u = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }), `createUser ${label}`).user;
  users.push(u.id);
  must(await admin.from("memberships").insert({ tenant_id: tenant, user_id: u.id, display_name: label, role, truck_id: truckId }), `membership ${label}`);
  const client = createClient(URL, ANON, opts);
  must(await client.auth.signInWithPassword({ email, password }), `signIn ${label}`);
  return client;
}

async function main() {
  console.log(`اختبار ضغط: ${TRUCKS} عربة × ${ROUNDS} جولات = ${TRUCKS * ROUNDS} طلب\n`);

  // ---------- تجهيز عميل مؤقت ----------
  const tenant = must(await admin.from("tenants").insert({
    name: "اختبار ضغط", slug: `load-${tag}`, plan: "fleet", status: "active", extra_trucks: Math.max(0, TRUCKS - 3),
  }).select("id").single(), "tenant");
  tenantId = tenant.id;
  const trucks = must(await admin.from("trucks").insert(
    Array.from({ length: TRUCKS }, (_, i) => ({ tenant_id: tenantId, name: `عربة ${i + 1}` })),
  ).select("id"), "trucks");
  const products = must(await admin.from("products").insert([
    { tenant_id: tenantId, name: "كرك", price: 5, cost: 2, has_sugar: true },
    { tenant_id: tenantId, name: "شباتي", price: 12, cost: 5, has_sugar: false },
  ]).select("id"), "products");

  console.log("بيعمل المستخدمين ويسجّل دخولهم…");
  const kitchen = await makeUser("owner", tenantId, "owner", null);
  const runners = [];
  for (let i = 0; i < trucks.length; i++) runners.push(await makeUser(`r${i + 1}`, tenantId, "runner", trucks[i].id));

  // ---------- المطبخ يسمع ----------
  const received = new Map();
  const channel = kitchen.channel(`load:${tenantId}`).on(
    "postgres_changes",
    { event: "INSERT", schema: "public", table: "orders", filter: `tenant_id=eq.${tenantId}` },
    (p) => received.set(p.new.id, performance.now()),
  );
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("الاشتراك اللحظي ما اشتغلش خلال 15 ثانية")), 15_000);
    channel.subscribe((s) => { if (s === "SUBSCRIBED") { clearTimeout(t); resolve(); } });
  });
  await new Promise((r) => setTimeout(r, 1000)); // نديله ثانية يثبت

  // ---------- الجولات ----------
  const sent = new Map(); // id → وقت الإرسال
  const rpcTimes = [];
  const errors = [];
  for (let round = 1; round <= ROUNDS; round++) {
    await Promise.all(runners.map(async (client, i) => {
      const id = randomUUID();
      const t0 = performance.now();
      sent.set(id, t0);
      const { error } = await client.rpc("place_order", {
        p_tenant: tenantId,
        p_order: {
          id, truck_id: trucks[i].id, plate: `LT ${i}${round}`, paid: round % 2 === 0, payment_method: round % 2 === 0 ? "cash" : "later",
          items: [{ product_id: products[0].id, qty: 2, sugar: "extra" }, { product_id: products[1].id, qty: 1 }],
        },
      });
      rpcTimes.push(performance.now() - t0);
      if (error) { errors.push(error.message); sent.delete(id); }
    }));
    process.stdout.write(`جولة ${round}/${ROUNDS} ✓\n`);
    await new Promise((r) => setTimeout(r, 300));
  }

  // نستنى آخر الإشعارات توصل (لحد 10 ثواني)
  const until = Date.now() + 10_000;
  while (Date.now() < until && [...sent.keys()].some((id) => !received.has(id))) await new Promise((r) => setTimeout(r, 200));

  const e2e = [...sent].filter(([id]) => received.has(id)).map(([id, t0]) => received.get(id) - t0);
  const missing = [...sent.keys()].filter((id) => !received.has(id)).length;

  // أرقام الطلبات: كل عربة 1..ROUNDS بدون تكرار ولا فراغ
  const rows = must(await admin.from("orders").select("truck_id, number").eq("tenant_id", tenantId), "orders");
  const byTruck = new Map();
  for (const r of rows) byTruck.set(r.truck_id, [...(byTruck.get(r.truck_id) ?? []), r.number]);
  const numbersOk = trucks.every((t) => {
    const n = (byTruck.get(t.id) ?? []).sort((a, b) => a - b);
    return n.length === ROUNDS && n.every((x, k) => x === k + 1);
  });

  const p95 = pct(e2e, 95);
  console.log(`
النتيجة
  طلبات اتبعتت:        ${TRUCKS * ROUNDS}
  اتسجلت:              ${rows.length}
  أخطاء:               ${errors.length}${errors.length ? `  (${[...new Set(errors)].slice(0, 3).join(" | ")})` : ""}
  وصلت المطبخ:          ${e2e.length}   ما وصلتش: ${missing}
  أرقام الطلبات سليمة:  ${numbersOk ? "أيوه" : "لأ"}

  تسجيل الطلب (rpc):    p50 ${ms(pct(rpcTimes, 50))} · p95 ${ms(pct(rpcTimes, 95))} · أقصى ${ms(Math.max(...rpcTimes))}
  لحد ما يوصل المطبخ:   p50 ${ms(pct(e2e, 50))} · p95 ${ms(p95)} · أقصى ${ms(Math.max(...e2e))}
`);
  const pass = errors.length === 0 && missing === 0 && numbersOk && rows.length === TRUCKS * ROUNDS && p95 < TARGET_MS;
  console.log(pass ? `✅ نجح: 95% من الطلبات وصلت المطبخ في أقل من ${TARGET_MS / 1000} ثانية` : "❌ ما نجحش. شوف الأرقام فوق");
  await kitchen.removeChannel(channel);
  process.exitCode = pass ? 0 : 1;
}

async function cleanup() {
  console.log("بيمسح بيانات التجربة…");
  if (tenantId) {
    const { error } = await admin.from("tenants").delete().eq("id", tenantId);
    if (error) console.error(`ما اتمسحش العميل المؤقت load-${tag}: ${error.message}`);
  }
  for (const id of users) await admin.auth.admin.deleteUser(id).catch(() => {});
}

try {
  await main();
} catch (e) {
  console.error(`❌ ${e.message}`);
  process.exitCode = 1;
} finally {
  await cleanup();
  process.exit();
}
