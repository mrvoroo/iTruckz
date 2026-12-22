import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onboardConfig } from "./config.ts";
import { INVOICE } from "./fixtures.ts";
import { OnboardError, certificateFromToken, onboard, type OnboardInput } from "./onboard.ts";
import { signingIdentity } from "./sign.ts";

// سيرفر وهمي مكان الهيئة: بيتحقق من الـ CSR بـ openssl ويطلّع شهادة عليه. ما فيش أي اتصال حقيقي.
const dir = mkdtempSync(join(tmpdir(), "einvoice-ca-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const run = (...args: string[]) => execFileSync("openssl", args, { cwd: dir, stdio: "pipe" }).toString("utf8");
run("ecparam", "-name", "secp256k1", "-genkey", "-noout", "-out", "ca.key");
run("req", "-x509", "-new", "-sha256", "-key", "ca.key", "-days", "2", "-subj", "/CN=Fake CA", "-out", "ca.pem");
run("ecparam", "-name", "secp256k1", "-genkey", "-noout", "-out", "other.key");
run("req", "-new", "-sha256", "-key", "other.key", "-subj", "/CN=other", "-out", "other.csr");

type Call = { path: string; headers: Record<string, string>; body: Record<string, string> };
type Override = (call: Call, n: number) => Response | undefined;

function authority(override: Override = () => undefined) {
  const calls: Call[] = [];
  let serial = 1000;
  const issue = (csr: string) => {
    run("x509", "-req", "-sha256", "-in", csr, "-CA", "ca.pem", "-CAkey", "ca.key", "-set_serial", String(serial++), "-days", "2", "-outform", "DER", "-out", "unit.der");
    return Buffer.from(readFileSync(join(dir, "unit.der")).toString("base64")).toString("base64");
  };
  const fetch = (async (url: string, init: RequestInit) => {
    const call: Call = { path: url.replace("https://fake.invalid/api", ""), headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) };
    calls.push(call);
    const forced = override(call, calls.length);
    if (forced) return forced;
    if (call.path === "/compliance") {
      if (call.headers.otp !== "123456") return Response.json({ errors: [{ code: "Invalid-OTP" }] }, { status: 400 });
      writeFileSync(join(dir, "unit.csr"), Buffer.from(call.body.csr, "base64"));
      run("req", "-in", "unit.csr", "-noout", "-verify");
      return Response.json({ requestID: 1234567890123, dispositionMessage: "ISSUED", binarySecurityToken: issue("unit.csr"), secret: "compliance-secret" });
    }
    if (call.path === "/compliance/invoices") return Response.json({ validationResults: { status: "PASS" }, reportingStatus: "REPORTED" });
    assert.equal(call.path, "/production/csids");
    return Response.json({ requestID: 99, binarySecurityToken: issue("unit.csr"), secret: "production-secret" });
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}
const input: OnboardInput = {
  environment: "simulation", baseUrl: "https://fake.invalid/api/", otp: "123456", unitId: "8e6000cf-1a98-4174-b3e7-b5d5954bc10d", businessType: "coffee", seller: INVOICE.seller,
};
const code = (c: string) => (e: unknown) => e instanceof OnboardError && e.code === c;

test("التسجيل كامل: طلب شهادة، 3 مستندات، وشهادة تشغيل على نفس المفتاح", async () => {
  const { calls, fetch } = authority();
  const out = await onboard(input, { fetch });
  assert.deepEqual(calls.map((c) => c.path), ["/compliance", "/compliance/invoices", "/compliance/invoices", "/compliance/invoices", "/production/csids"]);
  assert.equal(calls[0].headers.otp, "123456");
  assert.ok(calls.slice(1).every((c) => !("otp" in c.headers) && Buffer.from(c.headers.authorization.slice(6), "base64").toString().endsWith(":compliance-secret")));
  assert.equal(calls[4].body.compliance_request_id, "1234567890123");
  assert.equal(out.secret, "production-secret");
  signingIdentity(out.privateKeyPem, out.certificate);
  assert.ok(!calls.some((c) => JSON.stringify(c).includes("PRIVATE KEY")), "المفتاح ما يخرجش من السيرفر");
});

test("مستندات المطابقة: فاتورة ودائن ومدين، بسلسلة متصلة", async () => {
  const { calls, fetch } = authority();
  await onboard(input, { fetch });
  const docs = calls.slice(1, 4).map((c) => ({ xml: Buffer.from(c.body.invoice, "base64").toString("utf8"), hash: c.body.invoiceHash }));
  assert.deepEqual(docs.map((d) => /<cbc:InvoiceTypeCode name="(\d+)">(\d+)</.exec(d.xml)?.slice(1).join("/")), ["0200000/388", "0200000/381", "0200000/383"]);
  const pih = (xml: string) => /<cbc:ID>PIH<\/cbc:ID>.*?<cbc:EmbeddedDocumentBinaryObject[^>]*>([^<]+)/.exec(xml)?.[1];
  assert.equal(pih(docs[1].xml), docs[0].hash);
  assert.equal(pih(docs[2].xml), docs[1].hash);
});

test("طلب الشهادة فيه كل حقول الهيئة وتوقيعه سليم (SEC جدول 1)", async () => {
  const { calls, fetch } = authority();
  await onboard({ ...input, seller: { ...INVOICE.seller, name: "عربة ".repeat(16) } }, { fetch });
  writeFileSync(join(dir, "check.csr"), Buffer.from(calls[0].body.csr, "base64"));
  const text = run("req", "-in", "check.csr", "-noout", "-text", "-nameopt", "utf8,sep_comma_plus");
  for (const part of ["C=SA", "OU=الرياض", "secp256k1", "PREZATCA-Code-Signing", `3-${input.unitId}`, "300000000000003", "0100"]) assert.ok(text.includes(part), part);
  const raw = Buffer.from(Buffer.from(calls[0].body.csr, "base64").toString().replace(/-----[^-]+-----/g, ""), "base64");
  assert.ok(raw.includes("coffee") && raw.includes("طريق الملك فهد"));
  assert.match(text, /1-iTruckz\|2-1\.0\|3-/);
});

test("رمز غلط أو منتهي: خطأ واضح ومن غير أي خطوة بعده", async () => {
  const { calls, fetch } = authority();
  await assert.rejects(onboard({ ...input, otp: "000000" }, { fetch }), code("otp"));
  assert.equal(calls.length, 1);
  await assert.rejects(onboard({ ...input, otp: "12a456" }, { fetch }), code("otp"));
  assert.equal(calls.length, 1, "رمز شكله غلط ما يتبعتش");
});

test("أي خطوة وقعت توقف التسجيل بالسبب الصح", async () => {
  const cases: [string, Override][] = [
    ["network", () => { throw new Error("net"); }],
    ["network", (c) => (c.path === "/compliance" ? new Response("x", { status: 503 }) : undefined)],
    ["authority", (c) => (c.path === "/compliance" ? new Response("<html>") : undefined)],
    ["authority", (c) => (c.path === "/compliance" ? Response.json({ requestID: 1, secret: "s", binarySecurityToken: "bm90IGEgY2VydA==" }) : undefined)],
    ["compliance", (_, n) => (n === 3 ? Response.json({ validationResults: { errorMessages: [{ code: "BR-X", message: "غلط" }] }, reportingStatus: "NOT_REPORTED" }, { status: 400 }) : undefined)],
    ["network", (_, n) => (n === 4 ? new Response("", { status: 429 }) : undefined)],
    ["authority", (c) => (c.path === "/compliance" ? Response.json({ errors: [{ code: "Invalid-CSR", message: "x" }] }, { status: 400 }) : undefined)],
    ["authority", (c) => (c.path === "/compliance" ? new Response("", { status: 404 }) : undefined)],
    ["authority", (c) => (c.path === "/production/csids" ? new Response("{}", { status: 400 }) : undefined)],
  ];
  for (const [expected, override] of cases) await assert.rejects(onboard(input, { fetch: authority(override).fetch }), code(expected), expected);
});

test("رفض الهيئة: سببها يوصل الـ log", async () => {
  const { fetch } = authority(() => Response.json({ errors: [{ code: "Invalid-CSR", message: "bad template" }] }, { status: 400 }));
  await assert.rejects(onboard(input, { fetch }), /400 Invalid-CSR: bad template/);
});

test("شهادة تشغيل على مفتاح تاني مرفوضة", async () => {
  run("x509", "-req", "-sha256", "-in", "other.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-set_serial", "7", "-days", "2", "-outform", "DER", "-out", "other.der");
  const token = Buffer.from(readFileSync(join(dir, "other.der")).toString("base64")).toString("base64");
  const { fetch } = authority((c) => (c.path === "/production/csids" ? Response.json({ requestID: 1, secret: "s", binarySecurityToken: token }) : undefined));
  await assert.rejects(onboard(input, { fetch }), (e: unknown) => code("authority")(e) && /einvoice_key_mismatch/.test((e as Error).message));
});

test("الشهادة بتتقري بالشكلين: base64 لنص base64، أو DER مباشرة", () => {
  run("x509", "-in", "ca.pem", "-outform", "DER", "-out", "ca.der");
  const der = readFileSync(join(dir, "ca.der")).toString("base64");
  assert.equal(certificateFromToken(der), der);
  assert.equal(certificateFromToken(Buffer.from(der).toString("base64")), der);
});

test("التسجيل مقفول من غير متغيراته، وما يفتحش بيئة تانية", () => {
  const EINVOICE_KEY_SECRET = Buffer.alloc(32, 1).toString("base64");
  assert.equal(onboardConfig({}), null);
  assert.equal(onboardConfig({ EINVOICE_ONBOARD: "sandbox", EINVOICE_API_PRODUCTION: "https://p.invalid", EINVOICE_KEY_SECRET }), null);
  assert.equal(onboardConfig({ EINVOICE_ONBOARD: "sandbox", EINVOICE_API_SANDBOX: "http://s.invalid", EINVOICE_KEY_SECRET }), null);
  assert.equal(onboardConfig({ EINVOICE_ONBOARD: "sandbox", EINVOICE_API_SANDBOX: "https://s.invalid", EINVOICE_KEY_SECRET: "short" }), null);
  assert.equal(onboardConfig({ EINVOICE_ONBOARD: "sandbox", EINVOICE_API_SANDBOX: "https://s.invalid", EINVOICE_KEY_SECRET })?.baseUrl, "https://s.invalid");
});
