#!/usr/bin/env bash
# نسخة ما اتجربتش = مفيش نسخة. بيرجّعها في داتابيز جديدة مؤقتة، يشغّل الثوابت، ويقارن العدد والمجاميع بالأصل.
#   ./scripts/restore-check.sh backups/itruckz-….dump
# من غير أي رابط بيعمل Postgres مؤقت على الجهاز. أو RESTORE_SERVER_URL=postgres://… لسيرفر تجربة (بيعمل فيه داتابيز لوحدها ويمسحها).
# عمره ما بيلمس داتابيز الموقع. الاسترجاع الحقيقي: scripts/restore.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DUMP="${1:?حط مسار ملف الـ dump}"; MANIFEST="${DUMP%.dump}.manifest"
[ -f "$DUMP" ] && [ -f "$MANIFEST" ] || { echo "ناقص $DUMP أو $MANIFEST" >&2; exit 2; }
TMP="$(mktemp -d)"; STOP=true; DROP=true
trap 'eval "$DROP" || true; eval "$STOP" || true; rm -rf "$TMP"' EXIT

if [ -z "${RESTORE_SERVER_URL:-}" ]; then
  PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"; [ -n "$PGBIN" ] || PGBIN="$(pg_config --bindir)"
  chmod 755 "$TMP"; mkdir -m 777 "$TMP/pg"
  RUN=""; [ "$(id -u)" = "0" ] && RUN="runuser -u postgres --"
  $RUN "$PGBIN/initdb" -D "$TMP/pg/data" -A trust -U postgres >/dev/null
  $RUN "$PGBIN/pg_ctl" -D "$TMP/pg/data" -o "-p 54339 -k $TMP/pg -c listen_addresses=''" -l "$TMP/pg/log" -w start >/dev/null
  STOP='$RUN "$PGBIN/pg_ctl" -D "$TMP/pg/data" -m immediate stop >/dev/null'
  RESTORE_SERVER_URL="postgresql://postgres@/postgres?host=$TMP/pg&port=54339"
fi
SERVER=(psql "$RESTORE_SERVER_URL" -X -q -At -v ON_ERROR_STOP=1)
# pg_restore 17 وأحدث بيكتب إعداد (transaction_timeout) سيرفر أقدم من 17 ما يعرفوش. أي فرق تاني بيوقف الاسترجاع أو المقارنة
CLIENT="$(pg_restore --version | grep -oE '[0-9]+' | head -1)"; TARGET="$("${SERVER[@]}" -c "show server_version_num")"
[ "$CLIENT" -lt 17 ] || [ "$((TARGET / 10000))" -ge 17 ] || { echo "سيرفر الاسترجاع PostgreSQL $((TARGET / 10000)) أقدم من pg_restore اللي على الجهاز ($CLIENT). استخدم سيرفر 17 أو أحدث." >&2; exit 2; }
DB="restore_check_$$_$RANDOM"
"${SERVER[@]}" -c "create database $DB"
DROP='"${SERVER[@]}" -c "drop database if exists $DB with (force)"'
URL="$(sed -E "s#^(postgres(ql)?://[^/]*/)[^?]*#\1$DB#" <<<"$RESTORE_SERVER_URL")"

# الأدوار اللي Supabase بيعملها: الصلاحيات في النسخة مكتوبة بأساميها. الأدوار على مستوى السيرفر، فاللي بنزوّده بنشيله
ROLES="$("${SERVER[@]}" -c "select r from unnest(array['anon', 'authenticated', 'service_role', 'authenticator', 'dashboard_user', 'supabase_admin', 'supabase_auth_admin', 'nightly_reader', 'postgres']) r where r not in (select rolname from pg_roles)")"
for r in $ROLES; do "${SERVER[@]}" -c "create role $r nologin"; done
DROP="$DROP"'; for r in $ROLES; do "${SERVER[@]}" -c "drop role $r"; done'
psql "$URL" -X -q -v ON_ERROR_STOP=1 <<'SQL'
drop schema public;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
SQL
# الصلاحيات الافتراضية بتاعة أدوار Supabase الداخلية: محتاجة أدمن السيرفر، ومالهاش لازمة في الفحص
pg_restore -l "$DUMP" | grep -v ' DEFAULT ACL ' > "$TMP/list"
pg_restore --no-owner --exit-on-error -L "$TMP/list" -d "$URL" "$DUMP"

psql "$URL" -X -q -At -v ON_ERROR_STOP=1 -f scripts/backup-manifest.sql > "$TMP/now"
diff "$MANIFEST" "$TMP/now" > "$TMP/diff" || { echo "النسخة المسترجعة مش زي الأصل (< الأصل · > المسترجعة):"; cat "$TMP/diff"; exit 1; }
echo "العدد والمجاميع زي الأصل بالظبط: $(wc -l < "$MANIFEST") جدول"
NIGHTLY_DB_URL="$URL" ./scripts/nightly-check.sh
