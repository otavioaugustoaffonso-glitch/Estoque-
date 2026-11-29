#!/usr/bin/env bash
LOG="${LOCAL_LOG_DIR:-/tmp/estoque-local}"
for s in auth postgrest gateway; do [ -f "$LOG/$s.pid" ] && kill "$(cat "$LOG/$s.pid")" 2>/dev/null; rm -f "$LOG/$s.pid"; done
echo "Serviços locais encerrados."
