import { test } from "node:test";
import assert from "node:assert/strict";
import { CAR_BRANDS, POPULAR_CARS, carKey, modelsOf, searchCars } from "./cars.ts";

const first = (q: string) => searchCars(q)[0]?.name;

test("كل ماركة مرة وحدة، وكل اسم يدخل في خانة الطلب (30 حرف)", () => {
  const names = CAR_BRANDS.map((b) => carKey(b.name));
  assert.equal(new Set(names).size, names.length);
  for (const b of CAR_BRANDS) {
    const m = modelsOf(b).map((x) => x.name);
    assert.equal(new Set(m).size, m.length, `موديل مكرر في ${b.name}`);
    for (const n of [b.name, ...m]) assert.ok(n.trim() && n.length <= 30, n);
  }
  const all = CAR_BRANDS.flatMap((b) => modelsOf(b).map((x) => x.name));
  for (const p of POPULAR_CARS) assert.ok(all.includes(p), p);
});

test("البحث بأي كتابة: همزات ومسافات وإنجليزي وأرقام عربية", () => {
  assert.equal(first("النترا"), "إلنترا");
  assert.equal(first("لاند كروزر"), "لاندكروزر");
  assert.equal(first("camry"), "كامري");
  assert.equal(first("Land Cruiser"), "لاندكروزر");
  assert.equal(first("cs75"), "شانجان CS75");
  assert.equal(first("تيجو ٧"), "تيجو 7");
  assert.equal(first("toyota"), "تويوتا");
  assert.ok(searchCars("تويوتا").some((c) => c.name === "كامري"), "الماركة تطلّع موديلاتها");
  assert.deepEqual(searchCars("  "), []);
  assert.deepEqual(searchCars("مركبة فضائية"), []);
});
