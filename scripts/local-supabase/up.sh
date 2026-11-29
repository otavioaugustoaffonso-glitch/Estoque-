#!/usr/bin/env bash
# Sobe Auth + PostgREST + gateway locais (Postgres precisa estar rodando).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
source "$DIR/env.sh"
bash "$DIR/install.sh" >/dev/null
LOG="${LOCAL_LOG_DIR:-/tmp/estoque-local}"; mkdir -p "$LOG"
bash "$DIR/down.sh" >/dev/null 2>&1 || true
( cd "$LOCAL_BIN/auth" && \
  GOTRUE_DB_DRIVER=postgres GOTRUE_API_HOST=127.0.0.1 PORT=9999 \
  DATABASE_URL="postgres://supabase_auth_admin:postgres@$PGHOST:$PGPORT/$LOCAL_DB?search_path=auth" \
  GOTRUE_JWT_SECRET="$LOCAL_JWT_SECRET" GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated \
  GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role \
  API_EXTERNAL_URL="http://localhost:$LOCAL_GATEWAY_PORT/auth/v1" GOTRUE_SITE_URL="$LOCAL_SITE_URL" \
  GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_DISABLE_SIGNUP=false \
  GOTRUE_RATE_LIMIT_EMAIL_SENT=1000 GOTRUE_SMTP_ADMIN_EMAIL=nao-responda@localhost \
  nohup ./auth serve > "$LOG/auth.log" 2>&1 & echo $! > "$LOG/auth.pid" )
PGRST_DB_URI="postgres://authenticator:postgres@$PGHOST:$PGPORT/$LOCAL_DB" PGRST_DB_SCHEMAS=public \
  PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET="$LOCAL_JWT_SECRET" PGRST_SERVER_PORT=3001 \
  PGRST_DB_CHANNEL_ENABLED=true \
  nohup "$LOCAL_BIN/postgrest" > "$LOG/postgrest.log" 2>&1 & echo $! > "$LOG/postgrest.pid"
nohup node "$DIR/gateway.mjs" > "$LOG/gateway.log" 2>&1 & echo $! > "$LOG/gateway.pid"
sleep 2
echo "NEXT_PUBLIC_SUPABASE_URL=http://localhost:$LOCAL_GATEWAY_PORT"
echo "NEXT_PUBLIC_SUPABASE_ANON_KEY=$(node "$DIR/keys.mjs" anon)"
echo "SUPABASE_SERVICE_ROLE_KEY=$(node "$DIR/keys.mjs" service_role)"
