// صفحة البداية: زرار لكل نوع مستخدم يدخله على طول، وقايمة "جرّب إيه". على جهازك بس وببيانات وهمية.
import { createServer } from "node:http";
import { api, PIN } from "./data.mjs";

const SITE = "http://localhost:3100";
export const START_URL = "http://localhost:3101";

export const ROLES = [
  ["owner", "المالك", "التقارير والأرباح والتنبيهات والمنيو", ["افتح التقارير: كم ربحت؟ وفين الفرق في الكاش؟", "نزّل تقرير الشهر ملف إكسل", "غيّر سعر صنف، وبعدين شوف سجل العمليات", "ضيف بضاعة (خبز برجر مثلاً) واربطها بالبرجر، وشوفها تنقص مع البيع"]],
  ["seller", "البائع (سالم)", `يفتح وردية ويبيع. الرقم السري ${PIN}`, ["ابدأ وردية بـ 200 ريال فكّة", "بيع كرك كبير كاش، وبرجر بإضافات شبكة", "اعمل خصم 10%، وبعدين جرّب 20%: لازم يطلب المدير", "اقفل الوردية بمبلغ ناقص، وادخل كمالك وشوف التنبيه"]],
  ["kitchen", "المطبخ (ماجد)", `يشوف الطلبات أول ما توصل. الرقم السري ${PIN}`, ["افتحه في نافذة خفية جنب شاشة البائع", "ابعت طلب من البائع: لازم يظهر هنا في لحظتها"]],
  ["manager", "المديرة (ريم)", `توافق على الخصم والمرتجع. الرقم السري ${PIN}`, ["رجّع فلوس طلب اتسلّم", "امنع صنف خلص من البيع"]],
  ["new", "عميل جديد", "يسجّل عربة من الصفر بنفسه", ["سجّل بأي إيميل وهمي، والرسالة هتلاقيها في صندوق التجربة", "احسب: كم دقيقة لحد أول طلب؟"]],
  ["developer", "لوحة المطوّر", "كل العربات والاشتراكات. محتاجة تطبيق المصادقة على جوالك", ["مدّد الفترة التجريبية لعربة"]],
];

export const page = ({ title = "جرّب iTruckz على جهازك", note = "كل اللي هنا وهمي وعلى جهازك بس. كسّر براحتك.", base = "/as", mail = "http://localhost:54324", extra = "" } = {}) => `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>iTruckz · تجربة</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f0f9ff;color:#0b1b29;font:17px/1.7 system-ui,"Segoe UI",Tahoma,sans-serif}
header{background:#08202f;color:#eaf6fd;padding:36px 20px 30px;border-bottom:14px solid;border-image:repeating-linear-gradient(90deg,#0ea5e9 0 32px,#fff 32px 64px) 14}
main,header>div{max-width:1040px;margin:auto}h1{margin:0;font-size:30px}header p{margin:6px 0 0;color:#a9c8da}
main{padding:26px 20px 50px;display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(290px,1fr))}
section{background:#fff;border:1px solid #dbe5ee;border-radius:20px;padding:20px;display:flex;flex-direction:column}h2{margin:0;font-size:21px}
section p{margin:2px 0 10px;color:#526175}ul{margin:0 0 16px;padding-inline-start:20px;flex:1}
a.go{display:block;text-align:center;background:#0369a1;color:#fff;text-decoration:none;font-weight:700;padding:12px;border-radius:14px}a.go:focus-visible{outline:3px solid #fbb224;outline-offset:2px}
footer{max-width:1040px;margin:auto;padding:0 20px 40px;color:#334155}footer a{color:#0369a1}
</style>
<header><div><h1>${title}</h1><p>${note}</p></div></header>
<main>${ROLES.map(([key, name, what, tries]) => `<section><h2>${name}</h2><p>${what}</p><ul>${tries.map((t) => `<li>${t}</li>`).join("")}</ul><a class="go" href="${base}/${key}" target="_blank">ادخل</a></section>`).join("")}</main>
<footer><b>عشان تفتح اتنين مع بعض</b> (بائع ومطبخ مثلاً): افتح الصفحة دي مرة تانية في نافذة خفية. نفس المتصفح بيحتفظ بمستخدم واحد بس.<br>
رسائل الدخول الوهمية: <a href="${mail}" target="_blank">صندوق التجربة</a>${extra}</footer></html>`;

// نفس كوكي @supabase/ssr. الكوكي بتتشارك بين منافذ localhost، فالدخول من هنا بيشتغل على الموقع
export function sessionCookies(keys, session, oldCookies) {
  const name = `sb-${new URL(keys.API_URL).hostname.split(".")[0]}-auth-token`;
  const old = oldCookies.split(";").map((c) => c.trim().split("=")[0]).filter((n) => n.startsWith(name)).map((n) => `${n}=; Path=/; Max-Age=0`);
  if (!session) return old;
  const parts = ("base64-" + Buffer.from(JSON.stringify(session)).toString("base64url")).match(/.{1,3000}/g);
  const fresh = parts.map((v, i) => `${parts.length > 1 ? `${name}.${i}` : name}=${v}; Path=/; SameSite=Lax; Max-Age=86400`);
  return [...old.filter((o) => !fresh.some((f) => f.startsWith(o.split("=")[0] + "="))), ...fresh];
}

export function serveStart(keys, world) {
  const { signIn } = api(keys);
  const server = createServer(async (req, res) => {
    const role = req.url.match(/^\/as\/([a-z]+)$/)?.[1];
    if (!ROLES.some(([key]) => key === role)) return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page());
    try {
      const user = role === "owner" ? world.owner : role === "developer" ? world.developer : null;
      const cookies = sessionCookies(keys, user && (await signIn(user)), req.headers.cookie ?? "");
      cookies.push(`itz_device=${world.device}; Path=/; HttpOnly; SameSite=Lax; Max-Age=8640000`);
      const to = role === "developer" ? "/platform" : role === "new" ? "/login" : `/t/${world.slug}`;
      res.writeHead(302, { location: SITE + to, "set-cookie": cookies }).end();
    } catch (e) {
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" }).end(`ما قدرنا ندخّلك: ${e.message}`);
    }
  });
  return new Promise((done, fail) => server.once("error", fail).listen(3101, "localhost", () => done(server)));
}

/** بيمشي على كل زرار زي المتصفح ويتأكد إن الشاشة الصح فتحت (بيشتغل في CI) */
export async function check(world) {
  const open = async (role, path) => {
    const hop = await fetch(`${START_URL}/as/${role}`, { redirect: "manual" });
    const cookie = hop.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const r = await fetch(path ? `${SITE}/t/${world.slug}${path}` : hop.headers.get("location"), { headers: { cookie } });
    return { status: r.status, url: r.url, html: await r.text() };
  };
  for (const [role, path, text] of [["owner", "", world.name], ["owner", "/reports", "صافي"], ["owner", "/menu", "كرك زعفران"], ["owner", "/stock", "البضاعة"], ["seller", "", "سالم"], ["kitchen", "", "ماجد"], ["manager", "", "ريم"], ["new", "", "إيميل"], ["developer", "", "المصادقة"]]) {
    const r = await open(role, path);
    if (r.status !== 200 || !r.html.includes(text)) throw new Error(`${role} ${path}: ${r.status} ${r.url} وما فيهاش «${text}»`);
    console.log(`✓ ${role} ${path || "/"}`);
  }
}
