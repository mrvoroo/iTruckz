import { test } from "node:test";
import assert from "node:assert/strict";
import { discountOf, exact, notesFor, sar, toHalalas, withinLimit } from "./halalas.ts";
import { addLine, defaultOptions, keepValid, missingGroup, needsChoice, optionNames, toggleOption, unitHalalas, type MenuGroup, type MenuProduct } from "./menu.ts";

const size: MenuGroup = { id: "s", name: "الحجم", min: 1, max: 1, ask: true, options: [{ id: "s1", name: "عادي", price: 0 }, { id: "s2", name: "كبير", price: 3 }] };
const extra: MenuGroup = { id: "e", name: "الإضافات", min: 0, max: 2, ask: true, options: [{ id: "e1", name: "جبن", price: 2.1 }, { id: "e2", name: "بيض", price: 1.05 }, { id: "e3", name: "من غير بصل", price: 0 }] };
const sugar: MenuGroup = { id: "g", name: "السكر", min: 1, max: 1, ask: false, options: [{ id: "g1", name: "سكر عادي", price: 0 }, { id: "g2", name: "بدون سكر", price: 0 }] };
const burger: MenuProduct = { id: "p", name: "برجر", price: 19.99, categoryId: null, soldOut: false, groups: [size, extra] };
const tea: MenuProduct = { id: "t", name: "كرك", price: 3, categoryId: null, soldOut: false, groups: [sugar] };

test("الهللات من غير كسور", () => {
  assert.equal(toHalalas("9.99"), 999);
  assert.equal(toHalalas(0.1) + toHalalas(0.2), 30);
  assert.equal(toHalalas("5."), 500);
  for (const bad of ["", "-1", "abc", "1.2.3", "1e5"]) assert.equal(toHalalas(bad), 0, bad);
  assert.equal(sar(1250), "12.50");
  assert.equal(sar(1200), "12");
  assert.equal(exact(5), "0.05");
});

test("الخصم بنفس تقريب السيرفر", () => {
  assert.equal(discountOf(999, "percent", "10"), 100, "0.999 ← 1.00");
  assert.equal(discountOf(5, "percent", "10"), 1, "نص هللة لفوق");
  assert.equal(discountOf(2000, "percent", "12.5"), 250);
  assert.equal(discountOf(2000, "amount", "3.5"), 350);
  assert.ok(withinLimit(2000, 200, 10));
  assert.ok(!withinLimit(2000, 201, 10));
  assert.ok(!withinLimit(2000, 2000, 100), "المجاني للمدير حتى لو الحد 100");
  assert.ok(!withinLimit(2000, 1, 0));
});

test("ورق الباقي: 37 ← 40 و50 و100", () => {
  assert.deepEqual(notesFor(3700), [4000, 5000, 10_000]);
  assert.deepEqual(notesFor(5000), [10_000, 20_000, 50_000]);
});

test("الاختيارات: إجباري واحد بيتبدّل، والإضافات لحد الأقصى", () => {
  assert.ok(needsChoice(burger));
  assert.ok(!needsChoice(tea), "السكر ما يوقّفش البيع");
  assert.deepEqual(defaultOptions(tea), ["g1"]);
  let ids: string[] = [];
  assert.equal(missingGroup(burger, ids)?.id, "s");
  ids = toggleOption(size, ids, "s1");
  ids = toggleOption(size, ids, "s2");
  assert.deepEqual(ids, ["s2"]);
  assert.deepEqual(toggleOption(size, ids, "s2"), ["s2"], "الإجباري ما يتشالش");
  ids = toggleOption(extra, toggleOption(extra, ids, "e1"), "e2");
  assert.deepEqual(toggleOption(extra, ids, "e3"), ids, "وصل الحد");
  assert.deepEqual(toggleOption(extra, ids, "e1"), ["s2", "e2"]);
  assert.equal(missingGroup(burger, ids), null);
  assert.equal(unitHalalas(burger, ids), 1999 + 300 + 210 + 105);
});

test("السلة: نفس الاختيارات سطر واحد، والمختلف سطرين", () => {
  const l = { id: "1", productId: "p", qty: 1, options: ["s1", "e1"], note: "" };
  const two = addLine(addLine([l], { ...l, id: "2", options: ["e1", "s1"] }), { ...l, id: "3", options: ["s2"] });
  assert.deepEqual(two.map((x) => x.qty), [2, 1]);
  assert.equal(addLine([{ ...l, qty: 99 }], l)[0].qty, 99);
});

test("كرّر آخر طلب: الاختيار اللي اتشال من المنيو بيقع", () => {
  assert.deepEqual(keepValid(burger, ["s2", "e1", "gone"]), ["s2", "e1"]);
  assert.deepEqual(keepValid(tea, []), ["g1"]);
  assert.deepEqual(optionNames(tea, ["g1"]), []);
  assert.deepEqual(optionNames(tea, ["g2"]), ["بدون سكر"]);
});
