import { randomUUID } from "node:crypto";
import { createCsr } from "./csr.ts";
import type { StoredSecrets } from "./keys.ts";
import { signingIdentity } from "./sign.ts";
import { interpret, zatcaDirect } from "./zatca.ts";
import type { Credentials, EInvoicePayload, Environment } from "./types.ts";

// التسجيل: مفتاح وطلب شهادة ← شهادة مطابقة بالـ OTP ← 3 مستندات تجربة ← شهادة التشغيل (GL قسم 3).
// أي خطوة وقعت = ولا حاجة تتحفظ، والمفتاح يضيع، والمالك يطلّع رمز جديد.

export class OnboardError extends Error {
  readonly code: "otp" | "network" | "compliance" | "authority";
  constructor(code: "otp" | "network" | "compliance" | "authority", detail = "") {
    super(`einvoice_onboard_${code}${detail ? `: ${detail}` : ""}`);
    this.code = code;
  }
}

export type OnboardInput = {
  environment: Environment; baseUrl: string; otp: string; unitId: string; businessType: string;
  seller: EInvoicePayload["seller"];
};
type Certificate = { requestId: string; token: string; secret: string; certificate: string };

/** binarySecurityToken = base64 لنص الشهادة. لو طلع الـ DER نفسه بنقبله برضه */
export function certificateFromToken(token: string): string {
  const once = Buffer.from(token, "base64");
  if (once[0] === 0x30) return once.toString("base64");
  const text = once.toString("ascii").replace(/\s+/g, "");
  if (Buffer.from(text, "base64")[0] !== 0x30) throw new OnboardError("authority", "certificate");
  return text;
}

/** أسماء أخطائنا إحنا بس، عشان ما فيش محتوى مفتاح أو شهادة يوصل الـ log */
const reason = (e: unknown) => (e instanceof Error && /^einvoice_[a-z_]+$/.test(e.message) ? e.message : "certificate");

const FIRST_PIH = "NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==";

export async function onboard(input: OnboardInput, { fetch: send = fetch, now = () => new Date() }: { fetch?: typeof fetch; now?: () => Date } = {}): Promise<StoredSecrets> {
  if (!/^\d{6}$/.test(input.otp)) throw new OnboardError("otp"); // GL 3: ستة أرقام، وصالح ساعة
  if (!input.baseUrl.startsWith("https://")) throw new OnboardError("authority", "url");
  const base = input.baseUrl.replace(/\/+$/, "");

  async function post(path: string, headers: Record<string, string>, body: unknown): Promise<{ status: number; text: string }> {
    try {
      const res = await send(base + path, {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(20_000),
        headers: { "accept-version": "V2", "accept-language": "ar", "content-type": "application/json", accept: "application/json", ...headers },
        body: JSON.stringify(body),
      });
      return { status: res.status, text: await res.text() };
    } catch {
      throw new OnboardError("network");
    }
  }
  const basic = (c: { token: string; secret: string }) => ({ authorization: `Basic ${Buffer.from(`${c.token}:${c.secret}`).toString("base64")}` });
  function certificate(r: { status: number; text: string }): Certificate {
    if (r.status >= 500 || r.status === 429) throw new OnboardError("network", String(r.status));
    if (r.status !== 200) {
      // «الرمز غلط» لو الهيئة قالت كده بس. غير كده السبب عندنا (طلب الشهادة أو العنوان)، ولازم يبان في الـ log
      const detail = interpret(r.status, r.text, null).message ?? "";
      const otp = r.status < 500 && /otp/i.test(r.text);
      throw new OnboardError(otp ? "otp" : "authority", `${r.status} ${detail}`.slice(0, 500));
    }
    let b: Record<string, unknown>;
    try { b = JSON.parse(r.text) as Record<string, unknown>; } catch { throw new OnboardError("authority", "body"); }
    if (!b || typeof b.binarySecurityToken !== "string" || typeof b.secret !== "string" || !b.requestID) throw new OnboardError("authority", "body");
    return { requestId: String(b.requestID), token: b.binarySecurityToken, secret: b.secret, certificate: certificateFromToken(b.binarySecurityToken) };
  }

  const { privateKeyPem, csrPem } = createCsr({
    environment: input.environment, unitId: input.unitId, name: input.seller.name, vatNumber: input.seller.vatNumber,
    branch: input.seller.city, location: `${input.seller.buildingNo} ${input.seller.street} ${input.seller.district}`, industry: input.businessType,
  });
  const compliance = certificate(await post("/compliance", { otp: input.otp }, { csr: Buffer.from(csrPem).toString("base64") }));

  // GL 3.3.4.2: نوع 0100 محتاج فاتورة وإشعار دائن وإشعار مدين مبسّطين
  const at = new Date(now().getTime() + 3 * 3_600_000).toISOString();
  const sample: EInvoicePayload = {
    kind: "invoice", number: "TEST-1", issueDate: at.slice(0, 10), issueTime: at.slice(11, 19), originalNumber: null, reason: null, paymentMeans: "10",
    seller: input.seller, lines: [{ id: "1", name: "صنف تجربة", qty: "1", net: "10.00", vat: "1.50", total: "11.50" }], net: "10.00", vat: "1.50", total: "11.50",
  };
  const documents: EInvoicePayload[] = [sample,
    { ...sample, kind: "credit_note", number: "TEST-2", originalNumber: "TEST-1", reason: "تجربة" },
    { ...sample, kind: "debit_note", number: "TEST-3", originalNumber: "TEST-1", reason: "تجربة" }];
  const credentials: Credentials = { environment: input.environment, privateKeyPem, certificate: compliance.certificate, token: compliance.token, secret: compliance.secret };
  const provider = zatcaDirect({ now });
  let pih = FIRST_PIH;
  for (const [i, payload] of documents.entries()) {
    let doc;
    try { doc = provider.seal(payload, { icv: String(i + 1), pih }, credentials, randomUUID()); } catch (e) { throw new OnboardError("authority", reason(e)); }
    pih = doc.hash;
    const r = await post("/compliance/invoices", basic(compliance), { invoiceHash: doc.hash, uuid: doc.uuid, invoice: Buffer.from(doc.xml, "utf8").toString("base64") });
    const result = interpret(r.status, r.text, null);
    if (result.outcome === "retry" && (r.status >= 500 || r.status === 429)) throw new OnboardError("network", String(r.status));
    if (result.outcome !== "reported" && result.outcome !== "warned") throw new OnboardError("compliance", `${payload.kind} ${result.message ?? ""}`.slice(0, 500));
  }

  const production = certificate(await post("/production/csids", basic(compliance), { compliance_request_id: compliance.requestId }));
  // شهادة التشغيل لازم تكون على نفس المفتاح
  try { signingIdentity(privateKeyPem, production.certificate); } catch (e) { throw new OnboardError("authority", reason(e)); }
  return { privateKeyPem, certificate: production.certificate, token: production.token, secret: production.secret };
}
