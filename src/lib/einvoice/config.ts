import type { Environment } from "./types.ts";

type Env = Record<string, string | undefined>;

/** التسجيل مقفول لحد ما EINVOICE_ONBOARD يقول البيئة، وعنوانها ومفتاح الخزنة يبقوا موجودين */
export function onboardConfig(env: Env = process.env): { environment: Environment; baseUrl: string; keySecret: string } | null {
  const environment = env.EINVOICE_ONBOARD;
  if (environment !== "sandbox" && environment !== "simulation" && environment !== "production") return null;
  const baseUrl = env[`EINVOICE_API_${environment.toUpperCase()}`];
  const keySecret = env.EINVOICE_KEY_SECRET;
  if (!baseUrl?.startsWith("https://") || !keySecret || Buffer.from(keySecret, "base64").length !== 32) return null;
  return { environment, baseUrl, keySecret };
}
