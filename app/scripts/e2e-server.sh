#!/usr/bin/env bash
# Starts the production build against a freshly migrated and seeded TEST database, plus the job worker.
# Used by playwright.config.ts (webServer). Requires a prior `npm run build`.
set -euo pipefail
cd "$(dirname "$0")/.."
TEST_URL=$(grep -E '^TEST_DATABASE_URL=' .env | cut -d= -f2-)
export DATABASE_URL="${TEST_DATABASE_URL:-$TEST_URL}"
export APP_MODE=sandbox
[ -f .next/BUILD_ID ] || { echo "run npm run build first" >&2; exit 1; }
if curl -sf "http://localhost:${PORT:-3000}/api/health" >/dev/null 2>&1; then
  echo "port ${PORT:-3000} is already serving; stop the other server first" >&2
  exit 1
fi
npx tsx scripts/migrate.ts --reset >/dev/null
npx tsx scripts/seed.ts >/dev/null
# Fixture: keep the demo branch open around the clock so guest-ordering E2E does not depend on wall-clock time.
psql "$DATABASE_URL" -qc "UPDATE branches SET hours='[{\"weekday\":0,\"start\":0,\"end\":1440},{\"weekday\":1,\"start\":0,\"end\":1440},{\"weekday\":2,\"start\":0,\"end\":1440},{\"weekday\":3,\"start\":0,\"end\":1440},{\"weekday\":4,\"start\":0,\"end\":1440},{\"weekday\":5,\"start\":0,\"end\":1440},{\"weekday\":6,\"start\":0,\"end\":1440}]' WHERE slug='sarv-markazi'"
npx tsx scripts/worker.ts &
WORKER=$!
trap 'kill $WORKER 2>/dev/null || true' EXIT
npx next start -p "${PORT:-3000}"
