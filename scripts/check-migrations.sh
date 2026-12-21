#!/usr/bin/env bash
# F-5: كل migration جديد لازم رقمه يكون أكبر من آخر ملف على main (وإلا db push هيرفضه)، والملفات القديمة ما تتلمسش.
#   ./scripts/check-migrations.sh [فرع المقارنة، الافتراضي origin/main]
set -euo pipefail
export LC_ALL=C
BASE="${1:-origin/main}"
DIR=supabase/migrations
git rev-parse --verify -q "$BASE^{commit}" >/dev/null || { echo "مش لاقي $BASE" >&2; exit 1; }

last="$(git ls-tree --name-only "$BASE" "$DIR/" | sed 's|.*/||' | sort | tail -1)"
last="${last%%_*}"
bad=0
while IFS=$'\t' read -r st file; do
  [ -n "$st" ] || continue
  name="${file##*/}"
  if [ "$st" != "A" ]; then
    echo "✗ $name موجود على main، فما ينفعش يتعدّل أو يتمسح. اعمل ملف جديد." >&2; bad=1
  elif ! [[ "$name" =~ ^[0-9]{14}_[a-z0-9_]+\.sql$ ]]; then
    echo "✗ $name: الاسم لازم يبقى 14 رقم وبعدهم _اسم.sql" >&2; bad=1
  elif ! [[ "${name%%_*}" > "$last" ]]; then
    echo "✗ $name لازم رقمه يكون أكبر من $last" >&2; bad=1
  fi
done < <(git diff --no-renames --name-status "$BASE" HEAD -- "$DIR")
[ "$bad" = 0 ] && echo "أسماء الـ migrations سليمة (آخر ملف على main: $last)"
exit "$bad"
