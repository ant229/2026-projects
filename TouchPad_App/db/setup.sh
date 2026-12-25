#!/usr/bin/env bash
# Creates the Touchpad database, the read-only login that search uses, and the sample data.
# Usage: db/setup.sh           create it (stops if it already exists)
#        db/setup.sh --reset   delete the existing database first, including any real data in it
# Connects the way psql does, so PGHOST, PGUSER and PGPASSWORD all work.
set -euo pipefail
cd "$(dirname "$0")"

db="${TOUCHPAD_DB:-touchpad}"
reader_password="${TOUCHPAD_READER_PASSWORD:-touchpad_local}"

if [[ "${1:-}" == "--reset" ]]; then
  dropdb --if-exists "$db"
fi
createdb "$db"

run() { psql -d "$db" --quiet --set ON_ERROR_STOP=1 "$@"; }

run --single-transaction -f schema.sql
run --set db="$db" --set reader_password="$reader_password" <<'SQL'
SELECT 'CREATE ROLE touchpad_reader LOGIN'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'touchpad_reader') \gexec
ALTER ROLE touchpad_reader PASSWORD :'reader_password';
ALTER ROLE touchpad_reader SET default_transaction_read_only = on;
ALTER ROLE touchpad_reader SET statement_timeout = '5s';
GRANT CONNECT ON DATABASE :"db" TO touchpad_reader;
GRANT SELECT ON swim_results, imports TO touchpad_reader;
SQL
run --single-transaction -f sample_data.sql

echo "Database '$db' is ready with sample data."
