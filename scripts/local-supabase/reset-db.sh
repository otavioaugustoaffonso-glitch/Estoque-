#!/usr/bin/env bash
# Recria o banco local do zero: papéis do Supabase, Auth e migrations do app.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"; ROOT="$DIR/../.."
source "$DIR/env.sh"
export PGOPTIONS="-c client_min_messages=warning"
psql -q -d postgres -c "drop database if exists $LOCAL_DB with (force)" -c "create database $LOCAL_DB"
psql -q -v ON_ERROR_STOP=1 -d "$LOCAL_DB" -f "$DIR/bootstrap.sql"
# Migrations do Supabase Auth (executadas pelo próprio binário)
( cd "$LOCAL_BIN/auth" && GOTRUE_DB_DRIVER=postgres \
  DATABASE_URL="postgres://supabase_auth_admin:postgres@$PGHOST:$PGPORT/$LOCAL_DB?search_path=auth" \
  GOTRUE_JWT_SECRET="$LOCAL_JWT_SECRET" API_EXTERNAL_URL="http://localhost:$LOCAL_GATEWAY_PORT/auth/v1" \
  GOTRUE_SITE_URL="$LOCAL_SITE_URL" ./auth migrate >/dev/null 2>&1 )
psql -q -v ON_ERROR_STOP=1 -d "$LOCAL_DB" -c "grant all on all tables in schema auth to postgres; grant usage on schema auth to postgres; grant execute on all functions in schema auth to anon, authenticated, service_role;"
shopt -s nullglob
for f in "$ROOT"/supabase/migrations/*.sql; do
  psql -q -v ON_ERROR_STOP=1 -d "$LOCAL_DB" -f "$f" >/dev/null
done
echo "Banco $LOCAL_DB recriado."
