// بيانات اختبار بس: مفتاح وشهادة بيتولدوا وقت الاختبار بـ openssl ويتمسحوا. ما فيش مفتاح متخزن في الريبو.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Credentials, EInvoicePayload } from "./types.ts";

export function testCredentials(curve = "secp256k1"): Credentials {
  const dir = mkdtempSync(join(tmpdir(), "einvoice-test-"));
  try {
    const run = (...args: string[]) => execFileSync("openssl", args, { cwd: dir, stdio: "pipe" });
    run("ecparam", "-name", "secp256k1", "-genkey", "-noout", "-out", "ca.key");
    run("req", "-x509", "-new", "-sha256", "-key", "ca.key", "-days", "2", "-subj", "/DC=local/DC=test/CN=Test Sub CA", "-out", "ca.pem");
    run("ecparam", "-name", curve, "-genkey", "-noout", "-out", "unit.key");
    run("req", "-new", "-sha256", "-key", "unit.key", "-subj", "/C=SA/O=Test Truck/CN=TEST-EGS", "-out", "unit.csr");
    run("x509", "-req", "-sha256", "-in", "unit.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-set_serial", "123456789012345678901234567890", "-days", "2", "-outform", "DER", "-out", "unit.der");
    return {
      environment: "sandbox", privateKeyPem: readFileSync(join(dir, "unit.key"), "utf8"),
      certificate: readFileSync(join(dir, "unit.der")).toString("base64"), token: "test-token", secret: "test-secret",
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const INVOICE: EInvoicePayload = {
  kind: "invoice", number: "17", issueDate: "2026-12-20", issueTime: "01:30:05", originalNumber: null, reason: null, paymentMeans: "10",
  seller: {
    name: 'عربة "كرك" & <شاي>', vatNumber: "300000000000003", idScheme: "CRN", id: "1010010000",
    street: "طريق الملك فهد", buildingNo: "1234", district: "العليا", city: "الرياض", postalCode: "12345",
  },
  lines: [
    { id: "1", name: "كرك زعفران", qty: "3", net: "13.04", vat: "1.96", total: "15.00" },
    { id: "2", name: "برجر > دبل", qty: "1", net: "20.00", vat: "3.00", total: "23.00" },
  ],
  net: "33.04", vat: "4.96", total: "38.00",
};
export const CREDIT: EInvoicePayload = { ...INVOICE, kind: "credit_note", number: "CN-1", originalNumber: "17", reason: "العميل ألغى الطلب" };
export const FIRST_PIH = "NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==";
