#!/usr/bin/env bash
# Adds every credential Mimi's workflows use, with the exact id, name and settings the
# nodes expect, so you only open each one in n8n and paste your key (or click Connect).
# Credentials that already exist are left untouched. Safe to run again.
set -euo pipefail
source "$(dirname "$0")/lib/common.sh"
need_n8n

EXISTING="$($DC exec -T n8n sh -c 'f=/tmp/mimi-existing.json; n8n export:credentials --all --output=$f >/dev/null 2>&1 && node -e "for (const c of require(process.argv[1])) console.log(c.id)" $f; rm -f $f' 2>/dev/null || true)"
export EXISTING
SLOTS="$(JSRUN_ENV="EXISTING MIMI_ENV" jsrun scripts/lib/credential-slots.mjs)"
if [ "$SLOTS" = "[]" ]; then
  echo "All Mimi credentials already exist in n8n. Nothing to add."
else
  printf '%s' "$SLOTS" | import_credentials_stdin
  echo "Done. In n8n open Credentials and fill in the ones marked PASTE_… (docs/SETUP.md, step 5)."
fi
