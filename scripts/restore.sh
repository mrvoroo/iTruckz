#!/usr/bin/env bash
# استرجاع حقيقي على مشروع Supabase جديد وفاضي، بعد ما الـ migrations اتطبقت عليه (الخطوات في docs/RUNBOOK.md).
#   RESTORE_DB_URL=postgres://… ./scripts/restore.sh backups/itruckz-….dump
# بيرفض أي داتابيز فيها عربة واحدة، فما ينفعش يكتب فوق بيانات شغالة. كله عملية واحدة: يا كله يا ولا حاجة.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${RESTORE_DB_URL:?حط رابط المشروع الجديد في RESTORE_DB_URL}"
DUMP="${1:?حط مسار ملف الـ dump}"; MANIFEST="${DUMP%.dump}.manifest"
[ -f "$DUMP" ] && [ -f "$MANIFEST" ] || { echo "ناقص $DUMP أو $MANIFEST" >&2; exit 2; }
PSQL=(psql "$RESTORE_DB_URL" -X -q -At -v ON_ERROR_STOP=1)
# pg_restore 17 وأحدث بيكتب إعداد (transaction_timeout) سيرفر أقدم من 17 ما يعرفوش. أي فرق تاني بيوقف الاسترجاع أو المقارنة
CLIENT="$(pg_restore --version | grep -oE '[0-9]+' | head -1)"; TARGET="$("${PSQL[@]}" -c "show server_version_num")"
[ "$CLIENT" -lt 17 ] || [ "$((TARGET / 10000))" -ge 17 ] || { echo "سيرفر الاسترجاع PostgreSQL $((TARGET / 10000)) أقدم من pg_restore اللي على الجهاز ($CLIENT). استخدم سيرفر 17 أو أحدث." >&2; exit 2; }
[ "$("${PSQL[@]}" -c "select (select count(*) from public.tenants) + (select count(*) from auth.users)")" = 0 ] || { echo "الداتابيز دي فيها بيانات. الاسترجاع على مشروع جديد وفاضي بس." >&2; exit 1; }
TMP="$(mktemp -d)"; chmod 700 "$TMP"; trap 'rm -rf "$TMP"' EXIT

# نفس نسخة الـ migrations، وإلا أعمدة ناقصة أو زيادة
pg_restore --data-only -n supabase_migrations -t schema_migrations -f - "$DUMP" | awk '/^COPY/{on=1; next} /^\\\./{on=0} on{print $1}' | sort > "$TMP/then"
"${PSQL[@]}" -c "select version from supabase_migrations.schema_migrations" | sort > "$TMP/now"
diff "$TMP/then" "$TMP/now" > /dev/null || { echo "الـ migrations على المشروع الجديد مش زي النسخة. طبّق نفس نسخة الكود الأول." >&2; exit 1; }

{ echo "begin; set local session_replication_role = replica;" # من غير triggers: الصفوف زي ما كانت بالظبط
  "${PSQL[@]}" -c "select format('truncate %s cascade;', string_agg(format('%I.%I', schemaname, tablename), ', ')) from pg_tables where schemaname = 'public'" # صفوف الـ migrations نفسها موجودة في النسخة
  pg_restore --data-only --no-owner -n auth -t users -t identities -t mfa_factors -f - "$DUMP"
  pg_restore --data-only --no-owner -n public -f - "$DUMP"
  echo "commit;"
} > "$TMP/data.sql"
"${PSQL[@]}" -f "$TMP/data.sql" > /dev/null
"${PSQL[@]}" -f scripts/backup-manifest.sql > "$TMP/check"
diff "$MANIFEST" "$TMP/check" || { echo "المسترجع مش زي الأصل. ما تفتحش الموقع عليه." >&2; exit 1; }
NIGHTLY_DB_URL="$RESTORE_DB_URL" ./scripts/nightly-check.sh
echo "الاسترجاع كامل"
