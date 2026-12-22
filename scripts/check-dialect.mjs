// كلام الواجهة سعودي: يدوّر على الكلمات المصرية في النصوص (مش التعليقات) تحت src/ و public/offline.html.   node scripts/check-dialect.mjs
import ts from "typescript";
import { readFileSync, readdirSync } from "node:fs";

// كلمة هنا = ممنوعة، ومعاها و/ف/ب/ل/ال كمان. كلمة ليها معنى سعودي عادي (تاني = لا، إيه = نعم) ما تتحطش إلا لو أكيد مصري
const WORDS = "أكتر إنت إنتي اتاخد اتباع اتجهز اتحددش اتحول اتدفع اتدفعش اترفع اترفعت اترفض اتسجل اتطرحت اتعمل اتعملت اتقفل اتقفلت اتلغى اتلغت اتنسخ إزاي ازاي استنى النهارده امبارح ابعت بتاع بتاعت بتاعك بتتباع بتتلغي برضه بره تاني دلوقتي ده دي دوس زي عايز عايزة عاوز عشانك علشان فين كتير كده كويس لسه ليه مالكش متسجل مستنية مش مفيش محتاجين هتربط هيبقى هيقف وريني إحنا احنا اختار خالص بيها".split(" ")
  .concat("فكة انسلم".split(" ")); // رفضهم AhmadZz: «كاش البداية» و«تم التسليم»
const NOT = /(?:^|\s)ما\s+([\u0621-\u064a]+ش)(?=$|[\s.،؟!»])/g; // «ما اتدفعش»، «ما قدرناش»
const NOT_OK = new Set(["يعيش", "نعيش", "فيش"]);
// ملفات مراحل تانية شغالة عليها دلوقتي. كل واحدة تشيل سطرها لما تصلّح كلامها
const LATER = new Set([]);

const bad = new Set(WORDS);
const clean = (s) => s.replace(/[\u064b-\u0652]/g, "").replaceAll("بي واي دي", ""); // BYD اسم ماركة
function egyptian(text) {
  const t = clean(text);
  const words = (t.match(/[\u0621-\u064a]+/g) ?? []).filter((w) => bad.has(w) || bad.has(w.replace(/^[وفبل]/, "")) || bad.has(w.replace(/^[وف]?ال/, "")));
  return [...words, ...[...t.matchAll(NOT)].filter((m) => !NOT_OK.has(m[1])).map((m) => `ما ${m[1]}`)];
}

const files = readdirSync("src", { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && !f.name.endsWith(".test.ts")).map((f) => `${f.parentPath}/${f.name}`);
let found = 0;
const report = (file, line, text) => { const w = egyptian(text); if (w.length) { found++; console.error(`✗ ${file}:${line}  ${w.join("، ")}  ←  ${text.trim().replace(/\s+/g, " ").slice(0, 90)}`); } };
for (const file of files) {
  if (LATER.has(file)) continue;
  const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => {
    if (ts.isStringLiteralLike(n) || ts.isJsxText(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) report(file, src.getLineAndCharacterOfPosition(n.getStart()).line + 1, n.text);
    ts.forEachChild(n, visit);
  };
  visit(src);
}
readFileSync("public/offline.html", "utf8").replace(/<!--[^]*?-->/g, "").split("\n").forEach((l, i) => report("public/offline.html", i + 1, l));
if (found) { console.error(`\n${found} نص مصري في الواجهة. اكتبه بالسعودي.`); process.exit(1); }
console.log("كلام الواجهة سعودي");
