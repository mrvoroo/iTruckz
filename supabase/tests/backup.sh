#!/usr/bin/env bash
# النسخة الاحتياطية بترجع كاملة، والفحص بيمسك أي نقص. بيشتغل من scripts/test-db.sh على داتابيز الاختبار
set -euo pipefail
cd "$(dirname "$0")/../.."
DIR="$(mktemp -d)"; trap 'rm -rf "$DIR"' EXIT
fail() { echo "FAIL: $1"; exit 1; }
check() { RESTORE_SERVER_URL="$DATABASE_URL" ./scripts/restore-check.sh "$1" > "$DIR/out" 2>&1; }

F="$(BACKUP_DB_URL="$DATABASE_URL" ./scripts/backup.sh "$DIR")"
check "$F" || { tail -20 "$DIR/out"; fail "النسخة ما رجعتش"; }
echo "ok  نسخة ورجوع لداتابيز جديدة: نفس العدد والمجاميع، والثوابت سليمة"
[ "$(stat -c %a "$F")" = 600 ] || fail "ملف النسخة مفتوح لغير صاحبه"

# نسخة من لحظة، وبصمة من لحظة بعدها بريال واحد فرق: لازم يبان
cp "$F" "$DIR/a.dump"; sed -E '/^public.payments /s/amount=([0-9]+)/amount=1\1/' "${F%.dump}.manifest" > "$DIR/a.manifest"
if check "$DIR/a.dump"; then fail "فرق في فلوس الدفتر عدّى"; fi
grep -q "public.payments" "$DIR/out" || { cat "$DIR/out"; fail "وقف لسبب تاني"; }
echo "ok  فرق في مجموع الدفتر بيوقف الفحص"
head -c "$(($(stat -c %s "$F") * 2 / 3))" "$F" > "$DIR/b.dump"; cp "${F%.dump}.manifest" "$DIR/b.manifest"
if check "$DIR/b.dump"; then fail "ملف مقطوع عدّى"; fi
echo "ok  ملف نسخة مقطوع بيوقف الفحص"
[ "$(psql "$DATABASE_URL" -XAtc "select count(*) from pg_database where datname like 'restore_check_%'")" = 0 ] || fail "داتابيز الفحص المؤقتة ما اتمسحتش"
echo "ALL BACKUP TESTS PASSED"
