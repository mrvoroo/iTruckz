import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { decryptSecrets, encryptSecrets } from "./keys.ts";
import { runQueue, type EInvoiceStore, type Job } from "./worker.ts";
import { einvoiceMessage } from "./status.ts";
import { zatcaDirect } from "./zatca.ts";
import { FIRST_PIH, INVOICE, testCredentials } from "./fixtures.ts";
import type { EInvoiceProvider, ReportResult, SealedDocument } from "./types.ts";

const { environment, ...secrets } = testCredentials();
const creds = { environment, ...secrets };
const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b", U = "00000000-0000-0000-0000-0000000000f1";

test("خزنة المفاتيح: تتفك لنفس العربة والوحدة ونفس المفتاح بس", () => {
  const k = randomBytes(32).toString("base64");
  const sealed = encryptSecrets(secrets, A, U, k);
  assert.match(sealed, /^v1\.[\w-]+\.[\w-]+\.[\w-]+$/); // نفس شرط الداتابيز
  assert.ok(!sealed.includes("PRIVATE") && !Buffer.from(sealed.split(".")[3], "base64url").includes("PRIVATE"));
  assert.deepEqual(decryptSecrets(sealed, A, U, "sandbox", k), creds);
  assert.notEqual(encryptSecrets(secrets, A, U, k), sealed);
  assert.throws(() => decryptSecrets(sealed, B, U, "sandbox", k));
  assert.throws(() => decryptSecrets(sealed, A, B, "sandbox", k));
  assert.throws(() => decryptSecrets(sealed, A, U, "sandbox", randomBytes(32).toString("base64")));
  const [v, iv, tag, body] = sealed.split(".");
  assert.throws(() => decryptSecrets([v, iv, tag.slice(0, 6), body].join("."), A, U, "sandbox", k), /einvoice_bad_key_blob/);
  assert.throws(() => encryptSecrets(secrets, A, U, "short"), /EINVOICE_KEY_SECRET/);
});

/** طابور في الذاكرة بنفس عقد الداتابيز (المنطق الحقيقي بيتختبر في supabase/tests/95_einvoice.sql) */
function memory(count: number) {
  let icv = 0, pih = FIRST_PIH;
  const rows = Array.from({ length: count }, (_, i) => ({ id: String(i), doc: null as SealedDocument | null, done: null as ReportResult | null, waiting: false }));
  const store: EInvoiceStore = {
    async next(): Promise<Job | null> {
      const r = rows.find((x) => (!x.done || x.done.outcome === "retry") && !x.waiting);
      return r ? { id: r.id, token: "t", tenantId: A, unitId: U, attempts: 0, payload: r.doc ? null : INVOICE, icv: String(icv + 1), pih, sealed: r.doc } : null;
    },
    async credentials() { return { provider: "zatca", credentials: creds }; },
    async seal(job, doc) { assert.equal(doc.icv, String(icv + 1)); assert.equal(doc.pih, pih); rows[Number(job.id)].doc = doc; icv++; pih = doc.hash; return true; },
    async result(job, r) { const row = rows[Number(job.id)]; row.done = r; row.waiting = r.outcome === "retry"; return true; },
  };
  return { store, rows };
}
const zatca = (report: EInvoiceProvider["report"]): Record<string, EInvoiceProvider> => ({ zatca: { ...zatcaDirect(), report } });

test("السلسلة متصلة، والإعادة بتبعت نفس المستند بالحرف", async () => {
  const { store, rows } = memory(3);
  const sent: SealedDocument[] = [];
  let down = true;
  const providers = zatca(async (doc) => { sent.push(doc); return down ? { outcome: "retry", httpStatus: 503, message: null } : { outcome: "reported", httpStatus: 200, message: null }; });
  assert.deepEqual(await runQueue(store, providers), { sealed: 3, reported: 0, rejected: 0, retried: 3, lost: 0 });
  const [d1, d2, d3] = rows.map((r) => r.doc!);
  assert.deepEqual([d1.pih, d2.pih, d3.pih], [FIRST_PIH, d1.hash, d2.hash]);
  down = false;
  rows.forEach((r) => { r.waiting = false; });
  assert.deepEqual(await runQueue(store, providers), { sealed: 0, reported: 3, rejected: 0, retried: 0, lost: 0 });
  assert.deepEqual(sent.slice(3), sent.slice(0, 3));
});

test("لو الختم راح لعامل تاني ما بنبعتش", async () => {
  const { store } = memory(1);
  let sent = 0, given = false;
  const lost: EInvoiceStore = { ...store, seal: async () => false, next: async () => (given ? null : ((given = true), store.next())) };
  assert.equal((await runQueue(lost, zatca(async () => { sent++; return { outcome: "reported", httpStatus: 200, message: null }; }))).lost, 1);
  assert.equal(sent, 0);
});

test("خطأ مش متوقع = إعادة، ورسالته ما تتسجلش بنصها", async () => {
  const { store, rows } = memory(1);
  await runQueue(store, zatca(async () => { throw new Error("boom test-secret"); }));
  assert.equal(rows[0].done?.message, "einvoice_internal_error");
  assert.equal((await runQueue(memory(1).store, {})).retried, 1);
});

test("تسجيل النتيجة وقع في واحدة: الباقي يكمّل", async () => {
  const { store, rows } = memory(2);
  let first = true;
  const flaky: EInvoiceStore = { ...store, result: async (job, r) => { if (first) { first = false; rows[0].waiting = true; throw new Error("db"); } return store.result(job, r); } };
  const s = await runQueue(flaky, zatca(async () => ({ outcome: "reported", httpStatus: 200, message: null })));
  assert.deepEqual([s.lost, s.reported], [1, 1]);
});

test("كلام المالك: الأخطر أول، و«كله وصل» لما يوصل كله بس", () => {
  const s = { linked: true as const, environment: "production" as const, paused: false, delivered: 5, waiting: 0, overdue: 0, problem: 0, uninvoiced: 0 };
  assert.equal(einvoiceMessage(s).title, "كل فواتيرك وصلت");
  assert.equal(einvoiceMessage({ ...s, waiting: 3 }).title, "3 فواتير تنتظر الإرسال");
  assert.equal(einvoiceMessage({ ...s, uninvoiced: 1 }).tone, "warn");
  assert.equal(einvoiceMessage({ ...s, waiting: 3, overdue: 1 }).tone, "bad");
  assert.equal(einvoiceMessage({ ...s, overdue: 1, problem: 1 }).title, "فاتورة وحدة تحتاج مراجعة");
  assert.equal(einvoiceMessage({ ...s, paused: true }).tone, "warn");
  assert.equal(einvoiceMessage({ ...s, environment: "sandbox" }).sandbox, true);
  assert.equal(einvoiceMessage({ linked: false }).tone, "off");
  assert.equal(einvoiceMessage(null).tone, "warn");
});
