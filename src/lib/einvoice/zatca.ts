import { buildInvoice, clean } from "./xml.ts";
import { invoiceHash, signedProperties, signingIdentity, tlv, ublExtensions } from "./sign.ts";
import type { Credentials, Environment, EInvoiceProvider, EInvoicePayload, ChainPosition, ReportResult, SealedDocument } from "./types.ts";

type Options = {
  /** عنوان لكل بيئة. البيئة اللي من غير عنوان ما يخرجش منها أي طلب، وفاتورة التجربة ما تروحش للتشغيل */
  baseUrls?: Partial<Record<Environment, string>>;
  fetch?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
};

const collect = (v: unknown): string[] => {
  if (!Array.isArray(v)) return [];
  return v.map((m) => (typeof m === "string" ? m : [m?.code, m?.message].filter(Boolean).join(": "))).filter(Boolean);
};

/** الربط المباشر مع الهيئة (Reporting API للفواتير المبسّطة) */
export function zatcaDirect({ baseUrls = {}, fetch: send = fetch, now = () => new Date(), timeoutMs = 20_000 }: Options = {}): EInvoiceProvider {
  return {
    name: "zatca",

    seal(payload: EInvoicePayload, chain: ChainPosition, credentials: Credentials, uuid: string): SealedDocument {
      const id = signingIdentity(credentials.privateKeyPem, credentials.certificate);
      const parts = buildInvoice(payload, chain, uuid);
      const hash = invoiceHash(parts.hashed);
      const signature = id.sign(Buffer.from(hash, "base64")).toString("base64");
      const properties = signedProperties(id, now().toISOString().replace(/\.\d+Z$/, "Z"));
      const qr = tlv([
        [1, clean(payload.seller.name)], [2, payload.seller.vatNumber], [3, `${payload.issueDate}T${payload.issueTime}`],
        [4, payload.total], [5, payload.vat], [6, hash], [7, signature], [8, id.publicKeyDer], [9, id.stampSignature],
      ]);
      return { ...chain, uuid, hash, qr, xml: parts.assemble(ublExtensions(hash, signature, id, properties), qr) };
    },

    async report(doc: SealedDocument, credentials: Credentials): Promise<ReportResult> {
      const baseUrl = baseUrls[credentials.environment];
      if (!baseUrl?.startsWith("https://")) return { outcome: "retry", httpStatus: null, message: "einvoice_base_url_missing" };
      let res: Response;
      let text: string;
      try {
        res = await send(`${baseUrl.replace(/\/+$/, "")}/invoices/reporting/single`, {
          method: "POST",
          redirect: "manual", // ما نبعتش السر لعنوان تاني
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            authorization: `Basic ${Buffer.from(`${credentials.token}:${credentials.secret}`).toString("base64")}`,
            "accept-version": "V2", "accept-language": "ar", "content-type": "application/json", accept: "application/json",
          },
          body: JSON.stringify({ invoiceHash: doc.hash, uuid: doc.uuid, invoice: Buffer.from(doc.xml, "utf8").toString("base64") }),
        });
        text = await res.text();
      } catch (e) {
        return { outcome: "retry", httpStatus: null, message: `network: ${e instanceof Error ? e.name : "error"}` };
      }
      return interpret(res.status, text, res.headers.get("retry-after"));
    },
  };
}

/** 200 وصلت · 202 وصلت بملاحظات (ما تتبعتش تاني) · 400 مرفوضة · أي حاجة تانية نستنى ونعيد نفس المستند */
export function interpret(status: number, text: string, retryAfter: string | null): ReportResult {
  let body: Record<string, unknown> | null = null;
  try { const parsed: unknown = JSON.parse(text); if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>; } catch { /* مش JSON */ }
  const nested = (body?.validationResults ?? {}) as Record<string, unknown>;
  const errors = [...collect(body?.errors), ...collect(nested.errorMessages)];
  const warnings = [...collect(body?.warnings), ...collect(nested.warningMessages)];
  const state = String(body?.reportingStatus ?? body?.status ?? "").toUpperCase().replace(/[\s-]/g, "_");
  const message = [...errors, ...warnings].join(" | ").replace(/\u0000/g, "").slice(0, 2000) || null;

  if (status === 200 || status === 202) {
    if (state === "NOT_REPORTED") return { outcome: "rejected", httpStatus: status, message: message ?? state };
    // رد نجاح من غير تأكيد صريح (صفحة وسيط مثلاً): ما نقولش وصلت
    if (state !== "REPORTED") return { outcome: "retry", httpStatus: status, message: "einvoice_unexpected_body" };
    return { outcome: status === 202 || warnings.length ? "warned" : "reported", httpStatus: status, message };
  }
  // إعادة إرسال مستند وصل قبل كده. شكل الرد ده ما اتأكدش (docs/ZATCA.md)، فما نقبلوش غير لو قال REPORTED صراحة
  if (status === 409 && state === "REPORTED") return { outcome: "reported", httpStatus: status, message };
  // الرفض النهائي لازم يكون رد من الهيئة نفسها بسبب واضح
  if (status === 400 && (errors.length || state === "NOT_REPORTED")) return { outcome: "rejected", httpStatus: status, message: message ?? state };
  const wait = Number(retryAfter);
  return { outcome: "retry", httpStatus: status, message: message ?? `http_${status}`, ...(Number.isInteger(wait) && wait > 0 ? { retryAfterSeconds: Math.min(wait, 21_600) } : {}) };
}
