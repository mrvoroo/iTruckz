#!/usr/bin/env bash
# يشغّل اختبارات الحماية على Postgres فاضي:
#   DATABASE_URL=postgres://... ./scripts/test-db.sh   (CI أو أي قاعدة اختبار)
#   ./scripts/test-db.sh                                  (محلياً: ينشئ قاعدة مؤقتة)
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${DATABASE_URL:-}" ]; then
  PGBIN="$(ls -d /usr/lib/postgresql/*/bin | tail -1)"
  TMP="$(mktemp -d)"; chmod 777 "$TMP"
  RUN=""; [ "$(id -u)" = "0" ] && RUN="runuser -u postgres --"
  $RUN "$PGBIN/initdb" -D "$TMP/data" -A trust -U postgres >/dev/null
  $RUN "$PGBIN/pg_ctl" -D "$TMP/data" -o "-p 54329 -k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null
  trap '$RUN "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null; rm -rf "$TMP"' EXIT
  DATABASE_URL="postgresql://postgres@/postgres?host=$TMP&port=54329"
fi

PSQL=(psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1)
"${PSQL[@]}" -f supabase/tests/00_supabase_shim.sql
for f in supabase/migrations/*.sql; do "${PSQL[@]}" -f "$f"; done
for f in supabase/tests/[1-9]*.sql; do
  "${PSQL[@]}" -f "$f" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  //'
done
# التزامن بجلسات حقيقية متوازية
DATABASE_URL="$DATABASE_URL" ./supabase/tests/race.sh
DATABASE_URL="$DATABASE_URL" ./supabase/tests/backup.sh
