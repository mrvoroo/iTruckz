import { isIP } from "node:net";

/**
 * عنوان اللي فاتح الموقع، أو null لو ما نقدرش نثق فيه.
 * على Railway الـ edge بيكتب X-Real-IP بنفسه فوق أي قيمة جاية من المستخدم. X-Forwarded-For وغيره
 * المستخدم يقدر يبعته زي ما هو، فمش بنقراهم خالص. وبره Railway مفيش حد بيضمن الهيدر، فمفيش حد بالـ IP.
 */
export function clientIp(h: { get(name: string): string | null }, onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT_ID)): string | null {
  if (!onRailway) return null;
  const ip = (h.get("x-real-ip") ?? "").trim().toLowerCase();
  return isIP(ip) ? ipBucket(ip) : null;
}

/** IPv6: الجهاز الواحد عنده شبكة /64 كاملة يغيّر فيها براحته، فالحد على الشبكة مش على العنوان */
export function ipBucket(ip: string): string {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return mapped[1];
  if (isIP(ip) !== 6) return ip;
  const [head, tail] = ip.split("%")[0].split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const full = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${full.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}
