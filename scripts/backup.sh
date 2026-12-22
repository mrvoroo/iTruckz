#!/usr/bin/env bash
# نسخة كاملة من الداتابيز + بصمتها (العدد والمجاميع) من نفس اللحظة بالظبط.
#   BACKUP_DB_URL=postgres://... ./scripts/backup.sh [مجلد]        الرابط المباشر أو session pooler (5432)، مش 6543
# الناتج: itruckz-التاريخ.dump و itruckz-التاريخ.manifest. فيهم بيانات عملاء: ما يتحطوش في الريبو ولا يتبعتوا لحد.
# محتاج pg_dump بنفس نسخة السيرفر أو أحدث (Supabase = 17).
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
: "${BACKUP_DB_URL:?حط رابط الداتابيز في BACKUP_DB_URL}"
DIR="${1:-backups}"; mkdir -p "$DIR"
OUT="$DIR/itruckz-$(date -u +%Y%m%d-%H%M%S)"
trap '[ "$?" = 0 ] || { rm -f "$OUT.dump" "$OUT.manifest"; echo "النسخة ما كملتش" >&2; }' EXIT

# جلسة واحدة ماسكة لقطة، والـ dump والبصمة بياخدوا منها: بيع بيحصل دلوقتي ما يخلّيهمش مختلفين
coproc SNAP { psql "$BACKUP_DB_URL" -X -q -At -v ON_ERROR_STOP=1 2>&1; }
SNAP_IN="${SNAP[1]}"; SNAP_OUT="${SNAP[0]}"; SNAP_PID_="$SNAP_PID"
echo "begin isolation level repeatable read read only; select 'snapshot ' || pg_export_snapshot();" >&"$SNAP_IN"
read -r -t 60 WORD ID <&"$SNAP_OUT" && [ "$WORD" = snapshot ] || { echo "ما قدرناش نوصل للداتابيز" >&2; exit 1; }

# جلسات الدخول ما بتتنسخش: كل واحد بيدخل من جديد بعد الاسترجاع، والنسخة ما فيهاش مفاتيح دخول شغالة
SKIP=(); for t in sessions refresh_tokens mfa_amr_claims mfa_challenges flow_state one_time_tokens audit_log_entries; do SKIP+=("--exclude-table-data=auth.$t"); done
SCHEMAS=(-n public -n app -n auth)
[ -z "$(psql "$BACKUP_DB_URL" -X -At -c "select 1 from pg_namespace where nspname = 'supabase_migrations'")" ] || SCHEMAS+=(-n supabase_migrations)
pg_dump "$BACKUP_DB_URL" --snapshot="$ID" -Fc --no-owner "${SCHEMAS[@]}" "${SKIP[@]}" -f "$OUT.dump"

{ cat scripts/backup-manifest.sql; echo "commit;"; } >&"$SNAP_IN"
exec {SNAP_IN}>&-
cat <&"$SNAP_OUT" > "$OUT.manifest"
wait "$SNAP_PID_"
grep -q '^public.payments rows=' "$OUT.manifest"
echo "$OUT.dump"
