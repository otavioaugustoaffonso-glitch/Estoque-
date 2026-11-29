# Configuração do Supabase local (somente desenvolvimento/testes).
# Os valores abaixo NÃO são segredos de produção.
export LOCAL_DB=${LOCAL_DB:-estoque_local}
export PGHOST=${PGHOST:-localhost} PGPORT=${PGPORT:-5432} PGUSER=${PGUSER:-postgres} PGPASSWORD=${PGPASSWORD:-postgres}
export LOCAL_JWT_SECRET=${LOCAL_JWT_SECRET:-local-dev-jwt-secret-with-at-least-32-characters}
export LOCAL_BIN=${LOCAL_BIN:-$HOME/.cache/estoque-local-supabase}
export LOCAL_GATEWAY_PORT=${LOCAL_GATEWAY_PORT:-54321}
export LOCAL_SITE_URL=${LOCAL_SITE_URL:-http://localhost:3000}
