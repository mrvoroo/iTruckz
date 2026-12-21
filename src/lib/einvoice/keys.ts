import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { Credentials, Environment } from "./types.ts";

// خزنة مفاتيح العربات: AES-256-GCM بمفتاح من متغير سيرفر EINVOICE_KEY_SECRET (32 بايت base64).
// النص مربوط بالعربة والوحدة (AAD)، فلو اتنقل لصف عربة تانية ما يتفكش.

export type StoredSecrets = Omit<Credentials, "environment">;

function masterKey(secret: string): Buffer {
  const key = Buffer.from(secret, "base64");
  if (key.length !== 32) throw new Error("EINVOICE_KEY_SECRET لازم يكون 32 بايت base64");
  return key;
}
const aad = (tenantId: string, unitId: string) => Buffer.from(`einvoice:${tenantId}:${unitId}`);

export function encryptSecrets(value: StoredSecrets, tenantId: string, unitId: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(secret), iv);
  cipher.setAAD(aad(tenantId, unitId));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function decryptSecrets(sealed: string, tenantId: string, unitId: string, environment: Environment, secret: string): Credentials {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !body) throw new Error("einvoice_bad_key_blob");
  const tagBytes = Buffer.from(tag, "base64url");
  if (tagBytes.length !== 16) throw new Error("einvoice_bad_key_blob");
  const decipher = createDecipheriv("aes-256-gcm", masterKey(secret), Buffer.from(iv, "base64url"), { authTagLength: 16 });
  decipher.setAAD(aad(tenantId, unitId));
  decipher.setAuthTag(tagBytes);
  const text = Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  return { ...(JSON.parse(text) as StoredSecrets), environment };
}

export const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest();
