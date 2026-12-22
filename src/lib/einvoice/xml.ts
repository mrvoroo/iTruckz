import type { ChainPosition, EInvoicePayload } from "./types.ts";

// الـ XML بيتكتب من الأول بشكله القانوني (Canonical XML 1.1): من غير مسافات بين العناصر، والـ namespaces مترتبة،
// والعنصر الفاضي بفتحة وقفلة. فالـ hash بيتحسب على النص نفسه، والاختبار بيقارنه بـ xmllint --c14n11.

const UBL = "urn:oasis:names:specification:ubl:schema:xsd:";
export const ROOT_OPEN = `<Invoice xmlns="${UBL}Invoice-2" xmlns:cac="${UBL}CommonAggregateComponents-2" xmlns:cbc="${UBL}CommonBasicComponents-2" xmlns:ext="${UBL}CommonExtensionComponents-2">`;

/** النص زي ما بيتكتب في المستند والـ QR: من غير الحروف الممنوعة في XML 1.0 ولا مسافات زيادة */
export function clean(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
    .replace(/\s+/g, " ").trim();
}

/** هروب نصوص XML بقواعد C14N */
export function esc(text: string): string {
  return clean(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const cbc = (name: string, value: string, attrs = "") => `<cbc:${name}${attrs}>${esc(value)}</cbc:${name}>`;
const cac = (name: string, ...children: string[]) => `<cac:${name}>${children.join("")}</cac:${name}>`;
const sar = (name: string, value: string) => cbc(name, value, ' currencyID="SAR"');
const VAT_SCHEME = cac("TaxScheme", cbc("ID", "VAT"));

const attachment = (id: string, base64: string) =>
  cac("AdditionalDocumentReference", cbc("ID", id), cac("Attachment", cbc("EmbeddedDocumentBinaryObject", base64, ' mimeCode="text/plain"')));

export type InvoiceParts = {
  /** المستند اللي بيتحسب عليه الـ hash: من غير التوقيع والـ QR */
  hashed: string;
  /** المستند النهائي بعد ما التوقيع والـ QR يتحطوا */
  assemble(ublExtensions: string, qr: string): string;
};

export function buildInvoice(p: EInvoicePayload, chain: ChainPosition, uuid: string): InvoiceParts {
  const credit = p.kind !== "invoice"; // دائن أو مدين: نفس الشروط
  if (credit && (!p.originalNumber || !p.reason)) throw new Error("einvoice_credit_reference"); // BR-KSA-56 وBR-KSA-17
  if (!p.lines.length) throw new Error("einvoice_no_lines");

  const head = [
    cbc("ProfileID", "reporting:1.0"), // BR-KSA-EN16931-01
    cbc("ID", p.number),
    cbc("UUID", uuid),
    cbc("IssueDate", p.issueDate),
    cbc("IssueTime", p.issueTime), // BR-KSA-70: من غير Z = توقيت السعودية
    cbc("InvoiceTypeCode", { invoice: "388", credit_note: "381", debit_note: "383" }[p.kind], ' name="0200000"'), // BR-KSA-06: مبسّطة
    cbc("DocumentCurrencyCode", "SAR"),
    cbc("TaxCurrencyCode", "SAR"),
    credit ? cac("BillingReference", cac("InvoiceDocumentReference", cbc("ID", p.originalNumber!))) : "",
    cac("AdditionalDocumentReference", cbc("ID", "ICV"), cbc("UUID", chain.icv)), // BR-KSA-33 و34
    attachment("PIH", chain.pih), // BR-KSA-26 و61
  ].join("");

  // BR-KSA-28 لـ 30 و60
  const signature = cac("Signature", cbc("ID", "urn:oasis:names:specification:ubl:signature:Invoice"), cbc("SignatureMethod", "urn:oasis:names:specification:ubl:dsig:enveloped:xades"));

  const s = p.seller;
  const tail = [
    cac("AccountingSupplierParty", cac("Party",
      cac("PartyIdentification", cbc("ID", s.id, ` schemeID="${esc(s.idScheme)}"`)),
      cac("PostalAddress", cbc("StreetName", s.street), cbc("BuildingNumber", s.buildingNo), cbc("CitySubdivisionName", s.district),
        cbc("CityName", s.city), cbc("PostalZone", s.postalCode), cac("Country", cbc("IdentificationCode", "SA"))),
      cac("PartyTaxScheme", cbc("CompanyID", s.vatNumber), VAT_SCHEME),
      cac("PartyLegalEntity", cbc("RegistrationName", s.name)))),
    cac("AccountingCustomerParty"), // لازم في UBL، وفاضي في المبسّطة
    cac("PaymentMeans", cbc("PaymentMeansCode", p.paymentMeans), credit ? cbc("InstructionNote", p.reason!) : ""),
    cac("TaxTotal", sar("TaxAmount", p.vat)), // BT-111
    cac("TaxTotal", sar("TaxAmount", p.vat), cac("TaxSubtotal", sar("TaxableAmount", p.net), sar("TaxAmount", p.vat),
      cac("TaxCategory", cbc("ID", "S"), cbc("Percent", "15.00"), VAT_SCHEME))),
    cac("LegalMonetaryTotal", sar("LineExtensionAmount", p.net), sar("TaxExclusiveAmount", p.net), sar("TaxInclusiveAmount", p.total), sar("PayableAmount", p.total)),
    ...p.lines.map((l) => cac("InvoiceLine", cbc("ID", l.id), cbc("InvoicedQuantity", l.qty, ' unitCode="PCE"'), sar("LineExtensionAmount", l.net),
      cac("TaxTotal", sar("TaxAmount", l.vat), sar("RoundingAmount", l.total)), // KSA-11 وKSA-12
      cac("Item", cbc("Name", clean(l.name) || "صنف"), cac("ClassifiedTaxCategory", cbc("ID", "S"), cbc("Percent", "15.00"), VAT_SCHEME)),
      // السعر لكل كمية البند: فالكمية × السعر = صافي البند من غير كسور (BR-KSA-EN16931-11)
      cac("Price", sar("PriceAmount", l.net), cbc("BaseQuantity", l.qty, ' unitCode="PCE"')))),
  ].join("");

  return {
    hashed: `${ROOT_OPEN}${head}${tail}</Invoice>`,
    assemble: (ublExtensions, qr) =>
      `<?xml version="1.0" encoding="UTF-8"?>\n${ROOT_OPEN}${ublExtensions}${head}${attachment("QR", qr)}${signature}${tail}</Invoice>`,
  };
}
