// النظام كله على جهازك ببيانات جاهزة، من غير ما يلمس الموقع التجريبي. ويندوز وماك ولينكس. محتاج Docker.
//   npm run demo          يشغّل ويفتح صفحة البداية      npm run demo:stop   يقفل ويحتفظ بالبيانات
//   npm run demo:reset    يمسح بيانات التجربة ويبدأ من جديد
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { PEPPER, seed } from "./data.mjs";
import { check, serveStart, START_URL } from "./start-page.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = join(ROOT, ".demo"), WORLD = join(DIR, "world.json");
const PROJECT = "itruckz-demo", DB = `supabase_db_${PROJECT}`;
const SUPABASE = join(ROOT, "node_modules/supabase/dist/supabase.js"), NEXT = join(ROOT, "node_modules/next/dist/bin/next");

const CONFIG = `project_id = "${PROJECT}"
[api]
port = 54321
schemas = ["public"]
[db]
port = 54322
major_version = 17
[db.seed]
enabled = false
[realtime]
enabled = true
[studio]
enabled = false
[local_smtp]
enabled = true
port = 54324
[storage]
enabled = false
[edge_runtime]
enabled = false
[analytics]
enabled = false
[auth]
site_url = "http://localhost:3100"
additional_redirect_urls = ["http://localhost:3100/**"]
[auth.rate_limit]
email_sent = 1000
sign_in_sign_ups = 1000
token_verifications = 1000
token_refresh = 1000
[auth.mfa.totp]
enroll_enabled = true
verify_enabled = true
`;

class Stop extends Error {}
const say = (s) => console.log(`\n${s}`);
const quiet = (cmd, args) => spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", windowsHide: true });

/** أمر من أوامر node (supabase أو next). كلامه بيتكتب في ملف، وما بيظهرش إلا لو وقف */
function run(name, args, env) {
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8", env: { ...process.env, DO_NOT_TRACK: "1", ...env }, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ?? ""}`;
  writeFileSync(join(DIR, `${name}.log`), out);
  if (r.status !== 0) throw new Stop(`وقفنا في خطوة ${name}. آخر سطور:\n\n${out.split("\n").slice(-25).join("\n")}\nالتفاصيل كلها في .demo/${name}.log`);
  return r.stdout;
}
const supabase = (name, ...args) => run(name, [SUPABASE, ...args, "--workdir", DIR]);

function sql(text) {
  const r = spawnSync("docker", ["exec", "-i", "-e", "PGPASSWORD=postgres", DB, "psql", "-h", "127.0.0.1", "-U", "supabase_admin", "-d", "postgres", "-X", "-q", "-v", "ON_ERROR_STOP=1"], { input: text, encoding: "utf8", windowsHide: true });
  if (r.status !== 0) throw new Stop(`البيانات التجريبية ما دخلتش:\n${r.stderr || r.error}`);
}

function tools() {
  if (Number(process.versions.node.split(".")[0]) < 22) throw new Stop(`نسخة Node عندك ${process.versions.node}. نزّل 22 أو أحدث من https://nodejs.org`);
  if (!existsSync(SUPABASE) || !existsSync(NEXT)) throw new Stop("شغّل الأول: npm install");
  if (quiet("docker", ["--version"]).status !== 0) throw new Stop("محتاج Docker Desktop. نزّله من https://www.docker.com/products/docker-desktop وافتحه، وبعدين شغّل الأمر تاني");
}

const taken = (port) => new Promise((done) => {
  const s = connect({ port, host: "localhost" });
  s.once("connect", () => { s.destroy(); done(true); }).once("error", () => done(false));
});

async function up(checkOnly) {
  if (quiet("docker", ["info"]).status !== 0) throw new Stop("Docker مش شغال. افتح Docker Desktop، استنى لحد ما يكتب Running، وشغّل الأمر تاني");
  for (const port of [3100, 3101]) if (await taken(port)) throw new Stop(`المنفذ ${port} مشغول. غالباً التجربة شغالة في شاشة تانية، اقفلها الأول`);

  say("1 من 4: الداتابيز (أول مرة بتنزّل ملفات كبيرة، ممكن تاخد عشر دقايق حسب النت)");
  mkdirSync(join(DIR, "supabase"), { recursive: true });
  rmSync(join(DIR, "supabase/migrations"), { recursive: true, force: true });
  cpSync(join(ROOT, "supabase/migrations"), join(DIR, "supabase/migrations"), { recursive: true });
  writeFileSync(join(DIR, "supabase/config.toml"), CONFIG);
  supabase("database", "start");
  supabase("migrations", "migration", "up", "--include-all"); // تحديث فوق تجربة قديمة
  const keys = parseEnv(supabase("status", "status", "-o", "env"));

  say("2 من 4: عربة جاهزة بمنيو وموظفين وشغل 45 يوم");
  if (!existsSync(WORLD)) {
    const history = readFileSync(join(ROOT, "supabase/tests/reports_seed.sql"), "utf8");
    writeFileSync(WORLD, JSON.stringify(await seed(keys, sql, history), null, 2));
  }
  const world = JSON.parse(readFileSync(WORLD, "utf8"));

  // دي بتغلب أي .env.local عندك، فالتجربة ما توصلش للموقع التجريبي أبداً
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: keys.API_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY: keys.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: keys.SERVICE_ROLE_KEY,
    ROOT_DOMAIN: "itruckz.test", NEXT_PUBLIC_ROOT_DOMAIN: "itruckz.test", // دومين مش بتاعنا: الروابط تفضل /t/slug على localhost
    STAFF_PIN_PEPPER: PEPPER,
  };
  say("3 من 4: تجهيز الموقع (دقيقة أو اتنين)");
  run("build", [NEXT, "build"], env);

  say("4 من 4: التشغيل");
  const log = openSync(join(DIR, "site.log"), "w");
  const site = spawn(process.execPath, [NEXT, "start", "-p", "3100"], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ["ignore", log, log], windowsHide: true });
  const start = await serveStart(keys, world);
  const close = (code) => { site.kill(); start.close(); process.exit(code); };
  site.once("exit", () => { console.error("الموقع وقف. السبب في .demo/site.log"); process.exit(1); });
  process.once("SIGINT", () => close(0)).once("SIGTERM", () => close(0));
  for (let i = 0; !(await taken(3100)); i++) { if (i > 60) throw new Stop("الموقع ما فتحش خلال دقيقة"); await new Promise((r) => setTimeout(r, 1000)); }

  if (checkOnly) { site.removeAllListeners("exit"); await check(world); say("كله شغال"); close(0); }
  say(`جاهز. افتح:\n\n    ${START_URL}\n\nسيب الشاشة دي مفتوحة وانت بتجرب. للقفل: Ctrl+C وبعدها npm run demo:stop`);
  const [cmd, ...args] = process.platform === "win32" ? ["cmd", "/c", "start", "", START_URL] : [process.platform === "darwin" ? "open" : "xdg-open", START_URL];
  spawn(cmd, args, { stdio: "ignore", detached: true, windowsHide: true }).on("error", () => {}).unref();
}

try {
  const action = process.argv[2] ?? "up";
  mkdirSync(DIR, { recursive: true });
  tools();
  if (action === "tools") { run("supabase-version", [SUPABASE, "--version"]); say("الأدوات تمام"); }
  else if (action === "stop") { supabase("stop", "stop"); say("اتقفل، وبياناتك محفوظة"); }
  else if (action === "reset") {
    if (existsSync(join(DIR, "supabase/config.toml"))) supabase("stop", "stop", "--no-backup");
    rmSync(WORLD, { force: true });
    say("بيانات التجربة اتمسحت. npm run demo يبدأ من جديد");
  } else await up(action === "check");
} catch (e) {
  console.error(`\n${e instanceof Stop ? e.message : e.stack}\n`);
  process.exit(1);
}
