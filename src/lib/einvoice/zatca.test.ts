import { test } from "node:test";
import assert from "node:assert/strict";
import { X509Certificate, createHash, verify } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { buildInvoice, clean, esc } from "./xml.ts";
import { invoiceHash, signingIdentity, tlv } from "./sign.ts";
import { interpret, zatcaDirect } from "./zatca.ts";
import { CREDIT, FIRST_PIH, INVOICE, testCredentials } from "./fixtures.ts";

// المصادر: XML = XML Implementation Standard v1.2 · SEC = Security Features v1.2 · GL = Detailed Technical Guideline v2 (الروابط في docs/ZATCA.md)
const creds = testCredentials();
const UUID = "8e6000cf-1a98-4174-b3e7-b5d5954bc10d";
const chain = { icv: "1", pih: FIRST_PIH };
const provider = zatcaDirect({ now: () => new Date("2026-12-20T00:00:00.123Z") });
const doc = provider.seal(INVOICE, chain, creds, UUID);
const credit = provider.seal(CREDIT, { icv: "2", pih: doc.hash }, creds, UUID);
const pick = (xml: string, re: RegExp) => re.exec(xml)?.[1];
const hasXmllint = spawnSync("xmllint", ["--version"]).status === 0;

function readTlv(qr: string) {
  const b = Buffer.from(qr, "base64");
  const out = new Map<number, Buffer>();
  for (let i = 0; i < b.length; i += 2 + b[i + 1]) out.set(b[i], b.subarray(i + 2, i + 2 + b[i + 1]));
  return out;
}

/** نفس تحويلات الهيئة على المستند النهائي: شيل UBLExtensions وSignature ومرجع الـ QR (SEC 2.3.3) */
const strip = (xml: string) => xml.replace(/^<\?xml[^>]*\?>\n/, "").replace(/<ext:UBLExtensions>.*<\/ext:UBLExtensions>/, "")
  .replace(/<cac:Signature>.*?<\/cac:Signature>/, "").replace(/<cac:AdditionalDocumentReference><cbc:ID>QR<\/cbc:ID>.*?<\/cac:AdditionalDocumentReference>/, "");

test("أول PIH = القيمة الثابتة (XML BR-KSA-26)", () => {
  assert.equal(Buffer.from(createHash("sha256").update("0").digest("hex")).toString("base64"), FIRST_PIH);
});

test("الـ hash بيتحسب على المستند بعد شيل التوقيع والـ QR (SEC 2.3.3، GL 5.1)", () => {
  for (const d of [doc, credit]) {
    assert.equal(createHash("sha256").update(strip(d.xml)).digest("base64"), d.hash);
    assert.equal(pick(d.xml, /Id="invoiceSignedData".*?<ds:DigestValue>([^<]+)/), d.hash);
  }
});

test("النص اللي بنكتبه هو الشكل القانوني C14N 1.1 بالحرف", { skip: hasXmllint ? false : "xmllint مش موجود" }, () => {
  for (const d of [doc, credit]) {
    const c14n = execFileSync("xmllint", ["--nonet", "--c14n11", "-"], { input: strip(d.xml) }).toString("utf8");
    assert.equal(c14n, strip(d.xml));
    execFileSync("xmllint", ["--nonet", "--noout", "-"], { input: d.xml });
  }
});

test("hash ثابت لمستند ثابت (اتراجع بـ xmllint وقواعد الهيئة 3.4.9)", () => {
  assert.equal(invoiceHash(buildInvoice(INVOICE, chain, UUID).hashed), "kBTbGwnr8cb4P0TeLCHM2awDRncVzTWBPvIz3rVHbig=");
});

test("التوقيع ECDSA على hash الفاتورة بمفتاح الشهادة، DER (GL 5.2)", () => {
  const signature = Buffer.from(pick(doc.xml, /<ds:SignatureValue>([^<]+)/)!, "base64");
  const key = new X509Certificate(Buffer.from(creds.certificate, "base64")).publicKey;
  assert.equal(signature[0], 0x30);
  assert.ok(verify("sha256", Buffer.from(doc.hash, "base64"), key, signature));
  assert.ok(!verify("sha256", Buffer.from(credit.hash, "base64"), key, signature));
});

test("خصائص التوقيع: hash الشهادة والمُصدر والرقم والـ digest (GL 5.3 لـ 5.5)", () => {
  const props = pick(doc.xml, /(<xades:SignedProperties.*<\/xades:SignedProperties>)/)!;
  assert.equal(pick(props, /<ds:DigestValue[^>]*>([^<]+)/), Buffer.from(createHash("sha256").update(creds.certificate).digest("hex")).toString("base64"));
  assert.equal(pick(props, /X509SerialNumber[^>]*>([^<]+)/), "123456789012345678901234567890");
  assert.equal(pick(props, /X509IssuerName[^>]*>([^<]+)/), "CN=Test Sub CA, DC=test, DC=local");
  assert.equal(pick(props, /SigningTime>([^<]+)/), "2026-12-20T00:00:00Z");
  assert.equal(pick(doc.xml, /URI="#xadesSignedProperties".*?<ds:DigestValue>([^<]+)/), Buffer.from(createHash("sha256").update(props).digest("hex")).toString("base64")); // أداة الهيئة 3.4.9 بترفض غيره
});

test("الـ QR: العلامات 1 لـ 9 بالترتيب (SEC 4.1، GL 6)", () => {
  const t = readTlv(doc.qr);
  assert.deepEqual([...t.keys()], [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const text = (n: number) => t.get(n)!.toString("utf8");
  assert.equal(text(1), INVOICE.seller.name);
  assert.deepEqual([2, 3, 4, 5].map(text), ["300000000000003", "2026-12-20T01:30:05", "38.00", "4.96"]);
  assert.equal(text(6), doc.hash);
  assert.equal(text(7), pick(doc.xml, /<ds:SignatureValue>([^<]+)/));
  // GL 6: ‏88 بايت، وبيبدأ بـ OID بتاع secp256k1
  assert.equal(t.get(8)!.length, 88);
  assert.equal(t.get(8)!.subarray(0, 23).toString("hex"), "3056301006072a8648ce3d020106052b8104000a034200");
  // العلامة 9 هي توقيع المُصدر على الشهادة: آخر بايتات في الـ DER
  const der = Buffer.from(creds.certificate, "base64");
  assert.ok(der.subarray(der.length - t.get(9)!.length).equals(t.get(9)!));
  assert.equal(t.get(9)![0], 0x30);
  assert.equal(pick(doc.xml, /<cbc:ID>QR<\/cbc:ID>.*?<cbc:EmbeddedDocumentBinaryObject[^>]*>([^<]+)/), doc.qr);
});

test("أطول اسم عربة عربي (80 حرف) يفضل جوه حد الهيئة 1000 حرف، والأطول من بايت يترفض", () => {
  const long = provider.seal({ ...INVOICE, seller: { ...INVOICE.seller, name: "ش".repeat(80) } }, chain, creds, UUID);
  assert.ok(long.qr.length <= 1000, String(long.qr.length));
  assert.throws(() => tlv([[1, "ش".repeat(128)]]), /einvoice_tlv_too_long/);
});

test("السلسلة: الرقم وhash اللي قبله جوه المستند (XML BR-KSA-33 و26)", () => {
  assert.equal(pick(credit.xml, /<cbc:ID>ICV<\/cbc:ID><cbc:UUID>([^<]+)/), "2");
  assert.equal(pick(credit.xml, /<cbc:ID>PIH<\/cbc:ID>.*?<cbc:EmbeddedDocumentBinaryObject[^>]*>([^<]+)/), doc.hash);
});

test("الإشعار الدائن: 381 ومربوط بالفاتورة وبسبب (XML BR-KSA-05 و17 و56)", () => {
  assert.match(credit.xml, /<cbc:InvoiceTypeCode name="0200000">381</);
  assert.match(credit.xml, /<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>17</);
  assert.match(credit.xml, /<cbc:InstructionNote>العميل ألغى الطلب</);
  assert.match(doc.xml, /<cbc:InvoiceTypeCode name="0200000">388</);
  assert.doesNotMatch(doc.xml, /BillingReference|InstructionNote/);
  assert.throws(() => provider.seal({ ...CREDIT, reason: null }, chain, creds, UUID), /einvoice_credit_reference/);
  assert.throws(() => provider.seal({ ...CREDIT, originalNumber: null }, chain, creds, UUID), /einvoice_credit_reference/);
});

test("نص العميل ما يكسرش المستند ولا يدخّل عناصر", () => {
  assert.equal(esc('a&b<c>\u0000\u0007\uD800"'), 'a&amp;b&lt;c&gt;"');
  assert.equal(clean("  شاي\r\n\t كرك "), "شاي كرك");
  const evil = provider.seal({ ...INVOICE, lines: [{ ...INVOICE.lines[0], name: "</cbc:Name><cbc:ID>QR</cbc:ID>" }] }, chain, creds, UUID);
  assert.equal(evil.xml.match(/<cbc:ID>QR<\/cbc:ID>/g)?.length, 1);
});

test("اسم صنف فاضي ما يوقفش الطابور", () => {
  assert.match(provider.seal({ ...INVOICE, lines: [{ ...INVOICE.lines[0], name: " \u00a0" }] }, chain, creds, UUID).xml, /<cbc:Name>صنف</);
});

test("مفتاح مش بتاع الشهادة أو منحنى غلط مرفوض قبل الختم", () => {
  assert.throws(() => signingIdentity(testCredentials().privateKeyPem, creds.certificate), /einvoice_key_mismatch/);
  const p256 = testCredentials("prime256v1");
  assert.throws(() => signingIdentity(p256.privateKeyPem, p256.certificate), /einvoice_bad_curve/);
});

// ---------- الإبلاغ ----------
test("من غير عنوان لبيئة العربة ما يخرجش أي طلب", async () => {
  let calls = 0;
  const spy = (async () => { calls++; return new Response("{}"); }) as typeof fetch;
  const production = "https://production.invalid";
  assert.equal((await zatcaDirect({ fetch: spy }).report(doc, creds)).outcome, "retry");
  assert.equal((await zatcaDirect({ fetch: spy, baseUrls: { production } }).report(doc, creds)).outcome, "retry");
  assert.equal((await zatcaDirect({ fetch: spy, baseUrls: { sandbox: "http://plain.invalid" } }).report(doc, creds)).outcome, "retry");
  assert.equal(calls, 0);
});

test("الطلب: المسار والـ headers والمستند بالحرف (Developer Portal Manual v3)", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const spy = (async (url: string, init: RequestInit) => { seen = { url, init }; return Response.json({ reportingStatus: "REPORTED" }); }) as unknown as typeof fetch;
  const r = await zatcaDirect({ fetch: spy, baseUrls: { sandbox: "https://sandbox.invalid/base/" } }).report(doc, creds);
  assert.equal(r.outcome, "reported");
  assert.equal(seen!.url, "https://sandbox.invalid/base/invoices/reporting/single");
  const headers = seen!.init.headers as Record<string, string>;
  assert.equal(headers.authorization, `Basic ${Buffer.from("test-token:test-secret").toString("base64")}`);
  assert.equal(headers["accept-version"], "V2");
  assert.equal(seen!.init.redirect, "manual");
  const body = JSON.parse(String(seen!.init.body));
  assert.equal(body.invoiceHash, doc.hash);
  assert.equal(Buffer.from(body.invoice, "base64").toString("utf8"), doc.xml);
});

test("معنى كل رد", () => {
  const o = (status: number, body: unknown, after: string | null = null) => interpret(status, typeof body === "string" ? body : JSON.stringify(body), after);
  assert.equal(o(200, { status: "Reported" }).outcome, "reported");
  assert.equal(o(202, { reportingStatus: "REPORTED", validationResults: { warningMessages: [{ code: "BR-KSA-98", message: "late" }] } }).outcome, "warned");
  assert.equal(o(200, { reportingStatus: "NOT_REPORTED" }).outcome, "rejected");
  assert.deepEqual(o(400, { validationResults: { errorMessages: [{ code: "X", message: "bad" }] } }), { outcome: "rejected", httpStatus: 400, message: "X: bad" });
  // مش رد واضح من الهيئة: نستنى ونعيد، وما نقولش وصلت
  for (const [s, b] of [[200, "<html>login</html>"], [200, "{}"], [200, "null"], [400, "bad gateway"], [401, "{}"], [303, ""], [409, "{}"], [429, "{}"], [500, "{}"], [503, ""]] as const) {
    assert.equal(o(s, b).outcome, "retry", `${s} ${b}`);
  }
  assert.equal(o(409, { reportingStatus: "REPORTED" }).outcome, "reported");
  assert.equal(o(429, "{}", "99999999999").retryAfterSeconds, 21_600);
  assert.equal(o(400, { errors: ["a\u0000b"] }).message, "ab");
  assert.equal(o(429, "{}", "300").retryAfterSeconds, 300);
  assert.equal(o(429, "{}", "Wed, 21 Oct 2026 07:28:00 GMT").retryAfterSeconds, undefined);
});

test("انقطاع النت = إعادة، من غير ما السر يظهر في الرسالة", async () => {
  const down = (async () => { throw new Error("connect failed test-secret"); }) as typeof fetch;
  const r = await zatcaDirect({ fetch: down, baseUrls: { sandbox: "https://sandbox.invalid" } }).report(doc, creds);
  assert.deepEqual(r, { outcome: "retry", httpStatus: null, message: "network: Error" });
});
