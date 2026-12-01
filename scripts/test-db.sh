#!/usr/bin/env bash
# Runs the database tests against a throwaway local Postgres 16.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN=/usr/lib/postgresql/16/bin
PORT=54329
DATA="$(mktemp -d)"
LOG="$DATA.log"
chown postgres "$DATA" 2>/dev/null || true
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
cleanup() { as_pg "$BIN/pg_ctl -D '$DATA' stop -m fast" >/dev/null 2>&1 || true; rm -rf "$DATA" "$LOG"; }
trap cleanup EXIT
as_pg "$BIN/initdb -D '$DATA' -U postgres --auth=trust" >/dev/null
as_pg "$BIN/pg_ctl -D '$DATA' -l '$LOG' -o '-p $PORT -k /tmp -c listen_addresses=localhost' -w start" >/dev/null
URL="postgres://postgres@localhost:$PORT/postgres"
psql "$URL" -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/auth-stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  [ -e "$f" ] || continue
  psql "$URL" -q -v ON_ERROR_STOP=1 -f "$f"
done
cd "$ROOT"
TODI_TEST_PG="$URL" npx vitest run --config supabase/tests/vitest.config.ts "$@"
