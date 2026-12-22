#!/usr/bin/env bash
# رحلات الشاشات: Supabase محلي + نسخة إنتاج من الموقع + Playwright. محتاج Docker.
#   ./e2e/run.sh [أي خيارات لـ playwright]      SKIP_BUILD=1 لو البناء لسه هو هو
set -euo pipefail
cd "$(dirname "$0")/.."
./e2e/stack.sh up
set -a; . "${E2E_DIR:-/tmp/itruckz-e2e}/status.env"
NEXT_PUBLIC_SUPABASE_URL="$API_URL"; NEXT_PUBLIC_SUPABASE_ANON_KEY="$ANON_KEY"; SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY"
# دومين مش بتاعنا: الروابط تفضل /t/slug على localhost زي روابط التجربة
ROOT_DOMAIN=itruckz.test; NEXT_PUBLIC_ROOT_DOMAIN=itruckz.test
STAFF_PIN_PEPPER=e2e-only-pepper-e2e-only-pepper-e2e-only
set +a
[ -n "${SKIP_BUILD:-}" ] || npm run build
npx playwright test --config e2e/playwright.config.mjs --trace off "$@"

# الفلوس بعد كل اللي الشاشات عملته: نفس الفحص الليلي بنفس المستخدم اللي يقرا بس
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -f supabase/nightly-reader.sql -c "alter role nightly_reader password 'e2e-only'"
NIGHTLY_DB_URL="${DB_URL/postgres:postgres/nightly_reader:e2e-only}" ./scripts/nightly-check.sh
