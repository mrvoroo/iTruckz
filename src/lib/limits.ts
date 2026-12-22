import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { clientIp } from "@/lib/client-ip";
import { staffPepper, supabaseAdmin } from "@/lib/supabase/admin";

type Scope = "code_ip" | "code_email" | "verify_ip" | "verify_email" | "signup_ip" | "pin_ip" | "pin_device";
type Key = readonly [Scope, string];

// الأرقام نفسها في الداتابيز (hit_rate_limit). هنا بنبعت hash بسر السيرفر، فالعنوان ما بيتخزنش
const hash = (value: string) => createHmac("sha256", staffPepper()).update(`rate:${value}`).digest("hex");

export type Attempt = { lockedUntil: string | null; giveBack: () => Promise<void> };

async function attempt(keys: Key[]): Promise<Attempt> {
  const call = (add: 1 | -1) => Promise.all(keys.map(([scope, value]) => supabaseAdmin().rpc("hit_rate_limit", { p_scope: scope, p_key: hash(value), p_add: add })));
  // العدّاد نفسه وقع: ندخّل الناس (الخطأ بيتسجل لوحده)، وحد الـ 5 محاولات لكل موظف لسه شغّال
  const until = (await call(1)).map((r) => r.data as string | null).filter((x): x is string => !!x).sort();
  return { lockedUntil: until.at(-1) ?? null, giveBack: async () => { await call(-1); } };
}

const ip = async () => clientIp(await headers());

/** إيميل + عنوان: حد يكتب إيميل غيره ما يقدر يقفله عليه من مكان تاني */
export async function emailAttempt(kind: "code" | "verify", email: string): Promise<Attempt> {
  const from = await ip();
  return attempt(from ? [[`${kind}_ip`, from], [`${kind}_email`, `${email.toLowerCase()}|${from}`]] : []);
}

export async function signupAttempt(): Promise<Attempt> {
  const from = await ip();
  return attempt(from ? [["signup_ip", from]] : []);
}

/** رمز الموظف: ضيّق على الجهاز وواسع على العنوان، لأن العربة كلها على نفس النت */
export async function pinAttempt(deviceId: string): Promise<Attempt> {
  const from = await ip();
  return attempt([["pin_device", deviceId], ...(from ? [["pin_ip", from] as const] : [])]);
}

export const TOO_MANY = "محاولات كثيرة من نفس النت. انتظر شوي وجرّب مرة ثانية.";
