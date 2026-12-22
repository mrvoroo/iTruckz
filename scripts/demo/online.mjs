// نسخة التجربة الأونلاين: بيشغّل الموقع زي ما هو، وقدامه صفحة البداية (/demo) وصندوق الإيميلات الوهمية.
// بيانات وهمية بس. بيرفض يشتغل على أي داتابيز غير بتاعة التجربة، فزراير الدخول ما توصلش للموقع التجريبي ولا الحقيقي.
import { spawn } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { createServer, request } from "node:http";
import { page, ROLES, sessionCookies } from "./start-page.mjs";

const DEMO_DB = "https://mvpnarxtisagzmtquequ.supabase.co";
const env = process.env, API = env.NEXT_PUBLIC_SUPABASE_URL, KEY = env.SUPABASE_SERVICE_ROLE_KEY ?? "", PEPPER = env.STAFF_PIN_PEPPER ?? "";
if (API !== DEMO_DB && !(env.DEMO_LOCAL && /^http:\/\/(127\.0\.0\.1|localhost):/.test(API ?? ""))) {
  console.error("النسخة دي للتجربة بس، ومش هتشتغل على الداتابيز دي");
  process.exit(1);
}
const PORT = Number(env.PORT ?? 3000), SITE_PORT = PORT + 1, SLUG = "karak-demo", HOOK = randomBytes(24).toString("hex");
const DEVICE = createHmac("sha256", PEPPER).update("demo-device").digest("base64url");
const mails = [];

async function call(path, { body, token = KEY, method = "POST" } = {}) {
  const r = await fetch(API + path, { method, headers: { apikey: token === KEY ? KEY : env.NEXT_PUBLIC_SUPABASE_ANON_KEY, authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body && JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${path.split("?")[0]} ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
const link = (email) => call("/auth/v1/admin/generate_link", { body: { type: "magiclink", email } });
const open = (l) => call("/auth/v1/verify", { token: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, body: { type: l.verification_type, token_hash: l.hashed_token } });
const reset = () => call("/rest/v1/rpc/demo_reset", { body: { p_pepper: PEPPER, p_device_hash: createHash("sha256").update(DEVICE).digest("hex") } });
let ready = null; // أول تشغيل: لو مفيش عربة تجربة نعملها
const prepare = () => (ready ??= call(`/rest/v1/tenants?slug=eq.${SLUG}&select=id`, { method: "GET" }).then((t) => (t.length ? null : reset())).catch((e) => { ready = null; throw e; }));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const simple = (title, body) => `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>body{margin:auto;max-width:640px;padding:28px 20px;background:#f0f9ff;color:#0b1b29;font:17px/1.8 system-ui,"Segoe UI",Tahoma,sans-serif}section{background:#fff;border:1px solid #dbe5ee;border-radius:20px;padding:18px;margin:14px 0}
.go{display:inline-block;background:#0369a1;color:#fff;text-decoration:none;font:inherit;font-weight:700;padding:10px 20px;border:0;border-radius:14px;cursor:pointer}bdi{font-weight:700}a{color:#0369a1}a.go{color:#fff}</style><h1>${title}</h1>${body}`;
const html = (res, text, status = 200) => res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(text);
const EXTRA = `<br><a href="/demo/reset">ابدأ التجربة من جديد</a>: يمسح كل اللي عملته ويرجّع البيانات الأولى.`;

async function demo(req, res, path) {
  if (path === "/robots.txt") return res.writeHead(200, { "content-type": "text/plain" }).end("User-agent: *\nDisallow: /\n");
  if (path === "/demo/mail" && req.method === "POST") {
    if (req.headers["x-demo"] !== HOOK) return res.writeHead(404).end();
    let raw = "";
    for await (const c of req) raw += c;
    const { email } = JSON.parse(raw);
    mails.unshift({ id: randomBytes(12).toString("hex"), email, at: new Date(), link: await link(email) });
    mails.length = Math.min(mails.length, 20);
    return res.writeHead(200, { "content-type": "application/json" }).end("{}");
  }
  if (!KEY || PEPPER.length < 32) return html(res, simple("لسه بنجهّز", "<p>فاضل مفتاح واحد وتشتغل. جرّب بعد شوية.</p>"), 503);
  const secure = env.DEMO_LOCAL ? "" : "; Secure";
  const go = (to, session) => res.writeHead(302, { location: to, "cache-control": "no-store", "set-cookie": [...sessionCookies({ API_URL: API }, session, req.headers.cookie ?? ""), `itz_device=${DEVICE}; Path=/; HttpOnly; SameSite=Lax; Max-Age=8640000`].map((c) => c + secure) }).end();

  if (path === "/demo/mail") {
    const list = mails.map((m) => `<section><p>إلى <bdi dir="ltr">${esc(m.email)}</bdi> · ${m.at.toLocaleTimeString("ar-SA", { timeZone: "Asia/Riyadh", hour: "numeric", minute: "2-digit" })}</p><p>كود الدخول: <bdi>${esc(m.link.email_otp)}</bdi></p><a class="go" href="/demo/mail/${m.id}">ادخل من هنا</a></section>`).join("");
    return html(res, simple("صندوق التجربة", `<p>أي إيميل دخول بيوصل هنا، وما بيطلعش لحد. حدّث الصفحة لو الرسالة ما ظهرتش.</p>${list || "<p>لسه ما فيش رسايل.</p>"}`));
  }
  const mail = mails.find((m) => path === `/demo/mail/${m.id}`);
  if (mail) return go("/login", await open(mail.link).catch(() => null)); // /login بيودّي الداخل لعربته أو للتسجيل
  if (path === "/demo/reset") {
    if (req.method !== "POST") return html(res, simple("نبدأ من جديد؟", `<p>هيمسح كل الطلبات والورديات والعربات اللي عملتها في التجربة. بياخد ثواني، وبعده ادخل بالمستخدمين من الأول.</p><form method="post"><button class="go">امسح وابدأ من جديد</button></form><p><a href="/demo">لأ، ارجع</a></p>`));
    if (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin") return res.writeHead(403).end();
    await reset();
    mails.length = 0;
    return go("/demo", null);
  }
  await prepare();
  const role = path.match(/^\/demo\/as\/([a-z]+)$/)?.[1];
  if (!ROLES.some(([key]) => key === role)) return html(res, page({ title: "جرّب iTruckz", note: "كل اللي هنا وهمي ومنفصل عن الموقع. كسّر براحتك.", base: "/demo/as", mail: "/demo/mail", extra: EXTRA }));
  const session = role === "owner" || role === "developer" ? await open(await link(`${role}@demo.local`)) : null;
  go(role === "developer" ? "/platform" : role === "new" ? "/login" : `/t/${SLUG}`, session);
}

const site = spawn(process.execPath, ["--import", new URL("./mail-hook.mjs", import.meta.url).href, env.DEMO_SITE ?? "server.js"], { env: { ...env, PORT: String(SITE_PORT), HOSTNAME: "127.0.0.1", DEMO_PORT: String(PORT), DEMO_HOOK: HOOK }, stdio: "inherit" });
site.once("exit", (code) => process.exit(code || 1));
for (const s of ["SIGTERM", "SIGINT"]) process.once(s, () => site.kill(s));

createServer((req, res) => {
  const path = req.url.split("?")[0];
  res.setHeader("x-robots-tag", "noindex, nofollow");
  if (path === "/robots.txt" || path === "/demo" || path.startsWith("/demo/")) {
    return void demo(req, res, path).catch((e) => {
      console.error("demo", path, e.message);
      if (!res.headersSent) html(res, simple("ما اشتغلتش", `<p>جرّب تاني بعد دقيقة. لو فضلت كده ابعت لي الكلام ده:</p><p dir="ltr">${esc(e.message)}</p>`), 500);
    });
  }
  const up = request({ host: "127.0.0.1", port: SITE_PORT, method: req.method, path: req.url, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  up.once("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  res.once("close", () => up.destroy());
  req.pipe(up);
}).listen(PORT, "0.0.0.0", () => console.log(`demo on ${PORT}`));
