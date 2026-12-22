#!/usr/bin/env bash
# يفتح Issue بالعنوان ده، أو يعلّق على المفتوح بنفس العنوان عشان ما يتكررش كل ليلة.   nightly-issue.sh "العنوان" ملف
set -euo pipefail
BODY="$(printf '```\n%s\n```\n%s\n' "$(head -c 3000 "$2")" "${RUN_URL:-}")"
N="$(gh issue list --state open --limit 200 --json number,title --jq "map(select(.title == \"$1\"))[0].number // empty")"
if [ -n "$N" ]; then gh issue comment "$N" --body "$BODY"; else gh issue create --title "$1" --body "$BODY"; fi
