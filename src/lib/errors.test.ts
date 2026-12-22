import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { ERRORS, FIX, LOGIN_TEXT, OFFLINE_TEXT, errorCode, errorText, fixFor } from "./errors.ts";

const dir = "supabase/migrations/";
const sql = readdirSync(dir).map((f) => readFileSync(dir + f, "utf8")).join("\n");
const codes = [...new Set([...sql.matchAll(/(?:raise exception|v_broken :=) '([^'%]+)'/g)].map((m) => m[1]))];

test("كل كود خطأ في الـ migrations له سطر: وش صار ووش تسوي", () => {
  assert.ok(codes.length > 80, `لقينا ${codes.length} بس`);
  assert.deepEqual(codes.filter((c) => !Object.hasOwn(ERRORS, c)), []);
});

test("الجمل عربي بس، وفيها الحل، والزر موجود", () => {
  for (const [code, [what, action, fix]] of Object.entries(ERRORS)) {
    assert.ok(what.length > 5 && action.length > 5, code);
    assert.doesNotMatch(what + action, /[a-z_]/i, code);
    if (/حدّث الصفحة/.test(action)) assert.ok(fix, `${code}: يقول «حدّث الصفحة» من غير زر`);
    if (fix) assert.ok(FIX[fix].label, code);
  }
});

test("نفس الجملة ما توصّل لزرين مختلفين", () => {
  for (const [code, r] of Object.entries(ERRORS)) assert.equal(fixFor(`${r[0]} ${r[1]}`), r[2], code);
});

test("الكود يطلع صح من رسالة الداتابيز، والأطول ما ينخلط بالأقصر", () => {
  assert.equal(errorCode("forbidden_truck"), "forbidden_truck");
  assert.equal(errorCode('new row for relation "tenants" violates check constraint "tenants_vat_format"'), "tenants_vat_format");
  assert.equal(errorCode("JWT expired"), "not_authenticated");
  assert.equal(errorCode("order_items_immutable"), "immutable_field");
  assert.equal(errorCode("connection reset by peer"), null);
});

test("خطأ ما نعرفه: كلام مفهوم من غير أي إنجليزي", () => {
  assert.doesNotMatch(errorText("connection reset by peer"), /[a-z]/i);
  assert.equal(fixFor(errorText("connection reset by peer")), "reload");
  assert.equal(errorText("boom", "ما قدرنا نحفظ."), "ما قدرنا نحفظ.");
  assert.equal(fixFor(LOGIN_TEXT), "login");
  assert.doesNotMatch(OFFLINE_TEXT, /[a-z]/i);
});
