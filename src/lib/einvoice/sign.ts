import { X509Certificate, createPrivateKey, sign as ecSign } from "node:crypto";
import { esc } from "./xml.ts";
import { sha256 } from "./keys.ts";

// الختم والـ QR حسب: Security Features v1.2 (قسم 2.3.3 و4.1) وDetailed Technical Guideline v2 (قسم 5 و6).
// النقط اللي المستند ما حسمهاش مكتوبة في docs/ZATCA.md تحت «ما اتأكدش»، وكلها في الملف ده بس.

const DSIG = "http://www.w3.org/2000/09/xmldsig#";
const XADES = "http://uri.etsi.org/01903/v1.3.2#";
const SHA256_URI = "http://www.w3.org/2001/04/xmlenc#sha256";
const C14N11 = "http://www.w3.org/2006/12/xml-c14n11";
const XPATH = "http://www.w3.org/TR/1999/REC-xpath-19991116";
const SIG = "urn:oasis:names:specification:ubl:schema:xsd:";

/** hash الفاتورة: SHA-256 على الشكل القانوني من غير التوقيع والـ QR (قسم 5 خطوة 1) */
export const invoiceHash = (hashedXml: string) => sha256(hashedXml).toString("base64");

/** قسم 5 خطوة 3: base64 لنص الـ hex (مثال الدليل NjlhOTVm… = "69a95f…") */
const hexThenBase64 = (data: string) => Buffer.from(sha256(data).toString("hex")).toString("base64");

function derNext(b: Buffer, at: number): { tag: number; start: number; end: number } {
  let len = b[at + 1];
  let start = at + 2;
  if (len === undefined) throw new Error("einvoice_bad_certificate");
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n < 1 || n > 3) throw new Error("einvoice_bad_certificate");
    len = b.readUIntBE(start, n);
    start += n;
  }
  if (start + len > b.length) throw new Error("einvoice_bad_certificate");
  return { tag: b[at], start, end: start + len };
}

/** توقيع الهيئة على الشهادة: آخر جزء في X.509 ‏(tbs، الخوارزمية، التوقيع) */
export function certificateSignature(der: Buffer): Buffer {
  const outer = derNext(der, 0);
  const tbs = derNext(der, outer.start);
  const alg = derNext(der, tbs.end);
  const bits = derNext(der, alg.end);
  if (bits.tag !== 0x03 || der[bits.start] !== 0) throw new Error("einvoice_bad_certificate");
  return Buffer.from(der.subarray(bits.start + 1, bits.end));
}

export type SigningIdentity = {
  certificate: string;
  issuer: string;
  serial: string;
  publicKeyDer: Buffer;
  stampSignature: Buffer;
  sign(data: Buffer): Buffer;
};

export function signingIdentity(privateKeyPem: string, certificateBase64: string): SigningIdentity {
  const certificate = certificateBase64.replace(/\s+/g, "");
  const der = Buffer.from(certificate, "base64");
  const cert = new X509Certificate(der);
  const key = createPrivateKey(privateKeyPem);
  // المثال في قسم 6 (علامة 8) فيه OID بتاع secp256k1
  if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "secp256k1") throw new Error("einvoice_bad_curve");
  if (!cert.checkPrivateKey(key)) throw new Error("einvoice_key_mismatch");
  return {
    certificate,
    issuer: cert.issuer.split("\n").reverse().join(", "),
    serial: BigInt(`0x${cert.serialNumber}`).toString(),
    publicKeyDer: cert.publicKey.export({ type: "spki", format: "der" }),
    stampSignature: certificateSignature(der),
    sign: (data) => ecSign("sha256", data, key), // DER (مثال قسم 5 خطوة 2 بيبدأ بـ MEQC)
  };
}

export function signedProperties(id: SigningIdentity, signingTime: string): string {
  const ds = ` xmlns:ds="${DSIG}"`;
  return `<xades:SignedProperties xmlns:xades="${XADES}" Id="xadesSignedProperties"><xades:SignedSignatureProperties><xades:SigningTime>${esc(signingTime)}</xades:SigningTime>`
    + `<xades:SigningCertificate><xades:Cert><xades:CertDigest><ds:DigestMethod${ds} Algorithm="${SHA256_URI}"></ds:DigestMethod>`
    + `<ds:DigestValue${ds}>${hexThenBase64(id.certificate)}</ds:DigestValue></xades:CertDigest>`
    + `<xades:IssuerSerial><ds:X509IssuerName${ds}>${esc(id.issuer)}</ds:X509IssuerName><ds:X509SerialNumber${ds}>${id.serial}</ds:X509SerialNumber></xades:IssuerSerial>`
    + `</xades:Cert></xades:SigningCertificate></xades:SignedSignatureProperties></xades:SignedProperties>`;
}

/** زي ما أداة الهيئة 3.4.9 بتحسبه: base64 لنص الـ hex، مش للـ hash نفسه (مثال الدليل GL 5 بيقول غير كده، والأداة بترفضه) */
const propertiesDigest = (properties: string) => hexThenBase64(properties);

export function ublExtensions(hash: string, signature: string, id: SigningIdentity, properties: string): string {
  const xpath = (expr: string) => `<ds:Transform Algorithm="${XPATH}"><ds:XPath>${expr}</ds:XPath></ds:Transform>`;
  const digest = (value: string) => `<ds:DigestMethod Algorithm="${SHA256_URI}"></ds:DigestMethod><ds:DigestValue>${value}</ds:DigestValue>`;
  return `<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionURI>urn:oasis:names:specification:ubl:dsig:enveloped:xades</ext:ExtensionURI><ext:ExtensionContent>`
    + `<sig:UBLDocumentSignatures xmlns:sac="${SIG}SignatureAggregateComponents-2" xmlns:sbc="${SIG}SignatureBasicComponents-2" xmlns:sig="${SIG}CommonSignatureComponents-2">`
    + `<sac:SignatureInformation><cbc:ID>urn:oasis:names:specification:ubl:signature:1</cbc:ID><sbc:ReferencedSignatureID>urn:oasis:names:specification:ubl:signature:Invoice</sbc:ReferencedSignatureID>`
    + `<ds:Signature xmlns:ds="${DSIG}" Id="signature"><ds:SignedInfo><ds:CanonicalizationMethod Algorithm="${C14N11}"></ds:CanonicalizationMethod>`
    + `<ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256"></ds:SignatureMethod>`
    + `<ds:Reference Id="invoiceSignedData" URI=""><ds:Transforms>${xpath("not(//ancestor-or-self::ext:UBLExtensions)")}${xpath("not(//ancestor-or-self::cac:Signature)")}`
    + `${xpath("not(//ancestor-or-self::cac:AdditionalDocumentReference[cbc:ID='QR'])")}<ds:Transform Algorithm="${C14N11}"></ds:Transform></ds:Transforms>${digest(hash)}</ds:Reference>`
    + `<ds:Reference Type="http://www.w3.org/2000/09/xmldsig#SignatureProperties" URI="#xadesSignedProperties">${digest(propertiesDigest(properties))}</ds:Reference></ds:SignedInfo>`
    + `<ds:SignatureValue>${signature}</ds:SignatureValue><ds:KeyInfo><ds:X509Data><ds:X509Certificate>${id.certificate}</ds:X509Certificate></ds:X509Data></ds:KeyInfo>`
    + `<ds:Object><xades:QualifyingProperties xmlns:xades="${XADES}" Target="signature">${properties}</xades:QualifyingProperties></ds:Object>`
    + `</ds:Signature></sac:SignatureInformation></sig:UBLDocumentSignatures></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>`;
}

/** TLV: رقم العلامة بايت، والطول بايت، وبعدهم القيمة (قسم 6) */
export function tlv(fields: [number, string | Buffer][]): string {
  return Buffer.concat(fields.map(([tag, value]) => {
    const bytes = typeof value === "string" ? Buffer.from(value, "utf8") : value;
    if (bytes.length > 255) throw new Error("einvoice_tlv_too_long");
    return Buffer.concat([Buffer.from([tag, bytes.length]), bytes]);
  })).toString("base64");
}
