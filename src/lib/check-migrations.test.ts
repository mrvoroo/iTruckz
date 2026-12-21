import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// F-5: ملف migration جديد لازم اسمه يكون أكبر من آخر ملف على main، والقديم ما يتعدّلش
const SCRIPT = resolve("scripts/check-migrations.sh");

function run(change: (dir: string) => void): number | null {
  const repo = mkdtempSync(join(tmpdir(), "mig-"));
  try {
    const dir = join(repo, "supabase/migrations");
    const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], { cwd: repo, stdio: "pipe" });
    mkdirSync(dir, { recursive: true });
    git("init", "-q", "-b", "main");
    writeFileSync(join(dir, "20270101000001_a.sql"), "select 1;");
    writeFileSync(join(dir, "20270117000002_b.sql"), "select 2;");
    git("add", "."); git("commit", "-qm", "base"); git("checkout", "-qb", "work");
    change(dir);
    git("add", "-A"); git("commit", "-qm", "change", "--allow-empty");
    return spawnSync("bash", [SCRIPT, "main"], { cwd: repo }).status;
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

test("ملف أحدث يعدّي", () => assert.equal(run((d) => writeFileSync(join(d, "20270124000001_c.sql"), "")), 0));
test("من غير ملفات جديدة يعدّي", () => assert.equal(run(() => {}), 0));
test("ملف بتاريخ أقدم من آخر ملف يفشل", () => assert.equal(run((d) => writeFileSync(join(d, "20261222000001_c.sql"), "")), 1));
test("نفس رقم آخر ملف يفشل", () => assert.equal(run((d) => writeFileSync(join(d, "20270117000002_z.sql"), "")), 1));
test("اسم من غير رقم يفشل", () => assert.equal(run((d) => writeFileSync(join(d, "fix.sql"), "")), 1));
test("تعديل ملف قديم يفشل", () => assert.equal(run((d) => writeFileSync(join(d, "20270101000001_a.sql"), "select 9;")), 1));
test("مسح ملف قديم يفشل", () => assert.equal(run((d) => rmSync(join(d, "20270101000001_a.sql"))), 1));
