#!/usr/bin/env bash
# Supabase محلي كامل (داتابيز، دخول، realtime) لاختبارات الشاشات. نسخة مؤقتة من supabase/ بإعدادات اختبار،
# عشان supabase/config.jsonc الأصلي ما يتلمسش.   ./e2e/stack.sh up | down
set -euo pipefail
export DO_NOT_TRACK=1
cd "$(dirname "$0")/.."
DIR="${E2E_DIR:-/tmp/itruckz-e2e}"; CLI="$PWD/node_modules/.bin/supabase"

if [ "${1:-up}" = "down" ]; then "$CLI" stop --no-backup --workdir "$DIR"; exit; fi

mkdir -p "$DIR/supabase"
rm -rf "$DIR/supabase/migrations"; cp -r supabase/migrations "$DIR/supabase/migrations"
cat > "$DIR/supabase/config.toml" <<TOML
project_id = "itruckz-e2e"
[api]
port = 54321
schemas = ["public"]
[db]
port = 54322
major_version = 17
[db.seed]
enabled = false
[realtime]
enabled = true
[studio]
enabled = false
[local_smtp]
enabled = true
port = 54324
[storage]
enabled = false
[edge_runtime]
enabled = false
[analytics]
enabled = false
[auth]
site_url = "http://localhost:3100"
additional_redirect_urls = ["http://localhost:3100/**"]
[auth.rate_limit]
email_sent = 1000
sign_in_sign_ups = 1000
token_verifications = 1000
token_refresh = 1000
[auth.mfa.totp]
enroll_enabled = true
verify_enabled = true
TOML
"$CLI" start --workdir "$DIR" >"$DIR/start.log" 2>&1 || { tail -40 "$DIR/start.log"; exit 1; }
"$CLI" migration up --include-all --workdir "$DIR" >"$DIR/up.log" 2>&1 || { tail -20 "$DIR/up.log"; exit 1; } # لو كان شغال من قبل: الـ migrations الجديدة
"$CLI" status --workdir "$DIR" -o env > "$DIR/status.env"
echo "Supabase المحلي شغال"
