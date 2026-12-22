#!/usr/bin/env bash
# نفس ثوابت الاختبارات (supabase/tests/11_invariants.sql) على داتابيز حية، قراية بس.
#   NIGHTLY_DB_URL=postgres://nightly_reader... ./scripts/nightly-check.sh
# بيطبع «القاعدة|عدد المخالفات» بس، من غير أي بيانات. خروج: 0 سليم · 1 فيه مخالفة · غير كده الفحص نفسه ما اشتغلش.
set -euo pipefail
cd "$(dirname "$0")/.."
# I-17 (تقسيمات التقارير) في الاختبارات بس: محتاجة كل دوال التقارير، والمستخدم ده يقرا profit_report لوحده.
# الدوال بتتعمل مؤقتة في الجلسة وبتتمسح لوحدها. واللوحة مش مسموحة للمستخدم ده فبنستخدم رقم السجل
OUT="$( { echo 'begin;'
  for f in tlv check_invariants; do
    sed -n "/function tests.$f(/,/^end \$\$;/p" supabase/tests/11_invariants.sql | sed -e 's/\btests\./pg_temp./g' -e 's/c\.plate/c.id/g' -e "/'I-17'/d"
  done
  echo "set transaction read only;"
  echo "select rule, count(*) from pg_temp.check_invariants() group by 1 order by 1;"
  echo 'rollback;'
} | psql "$NIGHTLY_DB_URL" -X -q -At -v ON_ERROR_STOP=1)" || { echo "الفحص ما اشتغلش" >&2; exit 2; }
[ -z "$OUT" ] && { echo "كل الثوابت سليمة"; exit 0; }
echo "$OUT"; exit 1
