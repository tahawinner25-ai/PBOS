#!/usr/bin/env bash
# Restore test on a throwaway local PostgreSQL: build the schema, add a row, take a backup with backup-db.sh, restore it into an
# empty database and check the data and row-level security came back. It never touches a real Supabase project.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# Override to test a different set of migrations (for example the upgrade path).
MIGRATIONS_DIR="${PBOS_MIGRATIONS_DIR:-$ROOT/supabase/migrations}"

BIN=""
for d in /usr/lib/postgresql/*/bin /opt/homebrew/opt/postgresql*/bin /usr/local/opt/postgresql*/bin; do
  [ -x "$d/initdb" ] && BIN="$d"
done
if [ -z "$BIN" ] && command -v initdb >/dev/null 2>&1; then BIN="$(dirname "$(command -v initdb)")"; fi
if [ -z "$BIN" ]; then
  echo "PostgreSQL server binaries (initdb, pg_ctl, psql) not found. Install PostgreSQL 14+ or run these SQL files against a scratch database manually." >&2
  exit 2
fi

AS=()
if [ "$(id -u)" = "0" ]; then AS=(runuser -u postgres --); fi

TMPROOT="${PBOS_PG_TMPROOT:-${TMPDIR:-/tmp}}"
WORK="$(mktemp -d "$TMPROOT/pbos-pg.XXXXXX")"
if [ "$(id -u)" = "0" ]; then chown postgres "$WORK"; fi
PORT="${PBOS_PG_PORT:-54329}"

cleanup() {
  "${AS[@]}" "$BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

"${AS[@]}" "$BIN/initdb" -D "$WORK/data" -A trust -U postgres --no-sync >/dev/null
"${AS[@]}" "$BIN/pg_ctl" -D "$WORK/data" -l "$WORK/server.log" -w \
  -o "-c listen_addresses='' -c unix_socket_directories='$WORK' -c port=$PORT -c fsync=off" start >/dev/null

PSQL=("${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -X -q -v ON_ERROR_STOP=1)
"${PSQL[@]}" -d postgres -c "create database pbos_test" >/dev/null

echo "• stubs"
"${PSQL[@]}" -d pbos_test -f "$ROOT/supabase/tests/00_supabase_stubs.sql"
for f in "$MIGRATIONS_DIR"/*.sql; do
  echo "• migration $(basename "$f")"
  "${PSQL[@]}" -d pbos_test -f "$f"
done
echo "• seed"
"${PSQL[@]}" -d pbos_test -c "insert into public.waitlist (email) values ('restore-test@example.com')"
echo "• backup"
chmod 755 "$WORK"
( cd "$WORK" && "${AS[@]}" env PATH="$BIN:$PATH" SUPABASE_DB_URL="host=$WORK port=$PORT user=postgres dbname=pbos_test" bash -c "$(cat "$ROOT/scripts/backup-db.sh")" )
echo "• restore"
"${PSQL[@]}" -d postgres -c "create database pbos_restore" >/dev/null
"${PSQL[@]}" -v ON_ERROR_STOP=0 -d pbos_restore -f "$ROOT/supabase/tests/00_supabase_stubs.sql" >/dev/null 2>&1  # roles already exist in this cluster
"${PSQL[@]}" -d pbos_restore -c "drop schema public cascade"
"${AS[@]}" "$BIN/pg_restore" -h "$WORK" -p "$PORT" -U postgres --no-owner --exit-on-error -d pbos_restore "$WORK"/backups/*.dump
count="$("${PSQL[@]}" -d pbos_restore -tAc "select count(*) from public.waitlist where email='restore-test@example.com'")"
policies="select count(*) from pg_policies where schemaname='public'"
a="$("${PSQL[@]}" -d pbos_test -tAc "$policies")"; b="$("${PSQL[@]}" -d pbos_restore -tAc "$policies")"
[ "$count" = "1" ] && [ "$a" = "$b" ] || { echo "Restore test FAILED (rows=$count, policies $a vs $b)"; exit 1; }
echo "Restore test passed: the row came back and all $b policies exist."
