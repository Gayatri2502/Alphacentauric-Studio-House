#!/usr/bin/env bash
# Tests every connected account by READING from it (nothing is posted) and prints a table.
# It also fills linkedin.authorUrn in config/mimi.config.json from your LinkedIn sign-in.
# Exit code: 0 when every account works, 2 when one or more need attention.
set -euo pipefail
source "$(dirname "$0")/lib/common.sh"
need_config
need_n8n

$DC exec -T n8n n8n import:workflow --input=/import/workflows/05-connection-check.json >/dev/null 2>&1 \
  || { echo "Could not load the connection-check workflow into n8n."; exit 1; }
echo "Checking accounts (read-only)..."
# A second port pair, because the n8n server is already using the default ones.
OUT="$($DC exec -T -e N8N_RUNNERS_BROKER_PORT=5680 -e N8N_PORT=5690 n8n n8n execute --id=mimiConnCheck001 2>&1 || true)"
MARKER="$(printf '%s' "$OUT" | grep -o 'MIMICHECK[A-Za-z0-9+/=]*END' | head -1 || true)"
if [ -z "$MARKER" ]; then
  echo "The check did not finish. Last lines from n8n:"; printf '%s\n' "$OUT" | tail -20; exit 1
fi
export MARKER
JSRUN_ENV="MARKER MIMI_CONFIG" jsrun scripts/lib/connection-report.mjs
