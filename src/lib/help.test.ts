import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { HELP } from "./help.ts";
import { firstSteps } from "./first-steps.ts";

test("المساعدة: 3 سطور بالكثير، قصيرة، ومن غير إنجليزي", () => {
  for (const [k, h] of Object.entries(HELP)) {
    assert.ok(h.lines.length >= 1 && h.lines.length <= 3, k);
    for (const l of h.lines) { assert.ok(l.length <= 60, `${k}: «${l}» ${l.length}`); assert.doesNotMatch(l, /[a-z]/i, k); }
  }
});

test("كل شاشة عربة فيها علامة «؟»", () => {
  // الوردية والتقارير: مراحل 6 و7 شغالة عليهم، وكل واحدة تضيف help بنفسها. r = الإيصال اللي يشوفه العميل
  const later = ["shift", "reports", "r"];
  const dir = "src/app/t/[slug]/";
  const pages = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.includes(".") && !later.includes(d.name)).map((d) => d.name);
  assert.ok(pages.length >= 11);
  assert.deepEqual(pages.filter((p) => !/help="|<Help /.test(readFileSync(`${dir}${p}/page.tsx`, "utf8"))), []);
});

test("«ابدأ من هنا»: الخطوة تخلص من البيانات نفسها، وأسعار المثال تخلّيها ناقصة", () => {
  const done = (d: Parameters<typeof firstSteps>[1]) => firstSteps("/t/x", d).map((s) => s.done);
  assert.deepEqual(done({ products: 0, samplePrices: 0, staff: 0, hasOrder: false }), [false, false, false]);
  assert.deepEqual(done({ products: 8, samplePrices: 8, staff: 1, hasOrder: false }), [false, true, false]);
  assert.deepEqual(done({ products: 8, samplePrices: 0, staff: 1, hasOrder: true }), [true, true, true]);
  assert.equal(firstSteps("", { products: 0, samplePrices: 0, staff: 0, hasOrder: false })[0].href, "/menu?first=1");
});
