import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { column, safeText, xlsx } from "./xlsx.ts";

/** يقرا ملف من جوه الـ zip عن طريق الفهرس اللي في آخره (زي ما Excel بيعمل) */
function read(z: Buffer, name: string): string {
  let at = z.readUInt32LE(z.length - 6);
  for (let i = z.readUInt16LE(z.length - 12); i > 0; i--) {
    const len = z.readUInt16LE(at + 28), n = z.toString("utf8", at + 46, at + 46 + len), local = z.readUInt32LE(at + 42), size = z.readUInt32LE(at + 20);
    if (n === name) { const from = local + 30 + z.readUInt16LE(local + 26); return inflateRawSync(z.subarray(from, from + size)).toString(); }
    at += 46 + len;
  }
  throw new Error(`مش موجود: ${name}`);
}

test("الأرقام أرقام، والنص متأمّن من المعادلات", () => {
  const z = xlsx([{ name: "ملخص/1", rows: [["البند", "المبلغ"], ["=HYPERLINK(\"http://x\")", 12.5], ["<ب> & \"ج\"", -3], ["فاضي", null]] }]);
  const s = read(z, "xl/worksheets/sheet1.xml");
  assert.match(s, /<c r="B2" s="2"><v>12\.5<\/v><\/c>/);
  assert.match(s, /<c r="B3" s="0"><v>-3<\/v><\/c>/);
  assert.match(s, /'=HYPERLINK\(&quot;/);
  assert.match(s, /&lt;ب&gt; &amp; /);
  assert.ok(!s.includes("B4") && !s.includes("<f>"));
  assert.match(read(z, "xl/workbook.xml"), /name="ملخص 1"/);
});

test("كل بداية خطرة", () => {
  for (const s of ["=1", "+1", "-1", "@x", "  =1", "\t=1", "\u200f=1"]) assert.equal(safeText(s), `'${s}`);
  for (const s of ["كرك", "2× شاي", "SA03"]) assert.equal(safeText(s), s);
  assert.deepEqual([column(0), column(25), column(26), column(701)], ["A", "Z", "AA", "ZZ"]);
});
