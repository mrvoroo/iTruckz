import { createPrivateKey, generateKeyPairSync, sign as ecSign } from "node:crypto";
import { clean } from "./xml.ts";
import type { Environment } from "./types.ts";

// طلب الشهادة (PKCS#10) متكتوب DER هنا، فالسيرفر مش محتاج openssl.
// الحقول من Security Features v1.2 جدول 1. أماكنها جوه الشهادة واسم القالب مكتوبين في docs/ZATCA.md «ما اتأكدش».

export function der(tag: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts);
  if (body.length < 0x80) return Buffer.concat([Buffer.from([tag, body.length]), body]);
  const size = Buffer.from(body.length.toString(16).padStart(body.length > 0xff ? 4 : 2, "0"), "hex");
  return Buffer.concat([Buffer.from([tag, 0x80 | size.length]), size, body]);
}

function oid(text: string): Buffer {
  const [a, b, ...rest] = text.split(".").map(Number);
  const bytes = [a * 40 + b];
  for (const n of rest) {
    const group = [n & 0x7f];
    for (let v = Math.floor(n / 128); v > 0; v = Math.floor(v / 128)) group.unshift((v & 0x7f) | 0x80);
    bytes.push(...group);
  }
  return der(0x06, Buffer.from(bytes));
}

const utf8 = (s: string) => der(0x0c, Buffer.from(s, "utf8"));
const printable = (s: string) => der(0x13, Buffer.from(s, "ascii"));
const name = (...attrs: [string, Buffer][]) => der(0x30, ...attrs.map(([id, value]) => der(0x31, der(0x30, oid(id), value))));

const TEMPLATE: Record<Environment, string> = {
  sandbox: "TSTZATCA-Code-Signing", simulation: "PREZATCA-Code-Signing", production: "ZATCA-Code-Signing",
};

export type CsrInput = { environment: Environment; unitId: string; name: string; vatNumber: string; branch: string; location: string; industry: string };

/** يقصّ على حد الحقل من غير ما يكسر حرف */
const cut = (s: string, max: number) => [...clean(s)].slice(0, max).join("");

export function createCsr(input: CsrInput): { privateKeyPem: string; csrPem: string } {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "secp256k1" });
  const subject = name(
    ["2.5.4.6", printable("SA")], ["2.5.4.11", utf8(cut(input.branch, 64))], ["2.5.4.10", utf8(cut(input.name, 64))],
    ["2.5.4.3", utf8(`iTruckz-${input.unitId}`)],
  );
  const alternative = name(
    ["2.5.4.4", utf8(`1-iTruckz|2-1.0|3-${input.unitId}`)], // رقم الوحدة: المصنّع | الموديل | الرقم
    ["0.9.2342.19200300.100.1.1", utf8(input.vatNumber)],
    ["2.5.4.12", utf8("0100")], // فواتير مبسّطة بس
    ["2.5.4.26", utf8(cut(input.location, 128))],
    ["2.5.4.15", utf8(cut(input.industry, 128))],
  );
  const extension = (id: string, value: Buffer) => der(0x30, oid(id), der(0x04, value));
  const extensions = der(0x30,
    extension("1.3.6.1.4.1.311.20.2", printable(TEMPLATE[input.environment])),
    extension("2.5.29.17", der(0x30, der(0xa4, alternative))),
  );
  const info = der(0x30, der(0x02, Buffer.from([0])), subject, publicKey.export({ type: "spki", format: "der" }),
    der(0xa0, der(0x30, oid("1.2.840.113549.1.9.14"), der(0x31, extensions))));
  const signature = ecSign("sha256", info, privateKey);
  const csr = der(0x30, info, der(0x30, oid("1.2.840.10045.4.3.2")), der(0x03, Buffer.from([0]), signature));
  const lines = csr.toString("base64").match(/.{1,64}/g)!.join("\n");
  return {
    privateKeyPem: createPrivateKey(privateKey.export({ type: "sec1", format: "pem" })).export({ type: "pkcs8", format: "pem" }).toString(),
    csrPem: `-----BEGIN CERTIFICATE REQUEST-----\n${lines}\n-----END CERTIFICATE REQUEST-----\n`,
  };
}
