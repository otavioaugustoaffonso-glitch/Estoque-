#!/usr/bin/env bash
# Baixa os binários oficiais do Supabase Auth (GoTrue) e do PostgREST.
set -euo pipefail
source "$(dirname "$0")/env.sh"
mkdir -p "$LOCAL_BIN"; cd "$LOCAL_BIN"
AUTH_V=v2.180.0; PGRST_V=v12.2.3
if [ ! -x auth/auth ]; then
  mkdir -p auth && curl -fsSL "https://github.com/supabase/auth/releases/download/$AUTH_V/auth-$AUTH_V-x86.tar.gz" | tar xz -C auth
fi
if [ ! -x postgrest ]; then
  curl -fsSL "https://github.com/PostgREST/postgrest/releases/download/$PGRST_V/postgrest-$PGRST_V-linux-static-x64.tar.xz" | tar xJ
fi
echo "Binários em $LOCAL_BIN"
