import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { alertText, ALERT_KINDS } from "./alert-text.ts";

const names = new Map([["u1", "سالم"], ["u2", "فهد"]]);

test("كل نوع تنبيه في الداتابيز له جملة", () => {
  const dir = new URL("../../supabase/migrations/", import.meta.url);
  const sql = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
  const raised = [...sql.matchAll(/raise_alert\((?:p_tenant|s\.tenant_id|o\.tenant_id), (?:[\w.]+|null), '(\w+)'/g)].map((m) => m[1]);
  assert.ok(raised.length >= 8, "الاختبار لقى التنبيهات في الملفات");
  const audit = ["no_shift", "late_cash", "outside_shift", "late_upload", "old_price", "price_mismatch", "refund", "method_change", "cancel_after_prep", "item_removed", "old_menu"];
  for (const k of [...raised, ...audit, "shortage", "overage"]) assert.ok((ALERT_KINDS as readonly string[]).includes(k), `ناقص: ${k}`);
});

test("العجز بيقول المبلغ والمفروض واللي انعدّ من غير علامة سالب", () => {
  const t = alertText("shortage", { difference: -25.5, expected_cash: 300, counted_cash: 274.5 }, names);
  assert.match(t, /عجز 25\.50/);
  assert.match(t, /300/);
  assert.doesNotMatch(t, /-/);
});

test("الدرج الناقص بيقول مين قفّل آخر وردية", () => {
  assert.match(alertText("opening_gap", { gap: -50, opening_cash: 100, left_cash: 150, closed_by: "u2" }, names), /ناقص 50.*فهد/);
});

test("طلب ناقص واحد أو أكثر من الجهاز", () => {
  assert.match(alertText("device_gap", { count: 1 }, names), /طلب انكتب/);
  assert.match(alertText("device_gap", { count: 4 }, names), /4/);
});

test("بيانات ناقصة ما تكسر الجملة", () => {
  for (const k of ALERT_KINDS) {
    const t = alertText(k, {}, names);
    assert.ok(t.length > 5 && !/undefined|NaN|null/.test(t), `${k}: ${t}`);
  }
});

test("البضاعة: الناقص بالعدد وقيمته «حوالي»، ومن غير كلمة سرقة", () => {
  const n = new Map<string, string>();
  const t = alertText("stock_short", { name: "أكواب", unit: "حبة", short: 5, used: 60, value: 25 }, n);
  assert.match(t, /ناقص 5 من «أكواب»، حوالي 25 ر\.س\. انباع منه 60/);
  assert.match(alertText("stock_short", { name: "أكواب", short: 5, used: 60, value: 25, week: true }, n), /في آخر أسبوع/);
  assert.doesNotMatch(alertText("stock_short", { name: "أكواب", short: 5, used: 60, value: 0 }, n), /حوالي/);
  assert.match(alertText("stock_low", { name: "خبز", left: 12 }, n), /باقي 12 بس من «خبز»/);
  assert.match(alertText("stock_low", { name: "خبز", left: -2 }, n), /خلص/);
  for (const k of ALERT_KINDS.filter((x) => x.startsWith("stock"))) assert.doesNotMatch(alertText(k, { name: "أكواب" }, n), /سرق|حرامي/);
});
