#!/usr/bin/env bash
# Connects your Facebook Page and Instagram account to Mimi in one go.
# You paste three things (App ID, App secret, a short-lived token from Graph API Explorer).
# The script turns the token into a Page token that does not expire, saves it in n8n,
# writes your Page id and Instagram id into config/mimi.config.json, and checks permissions.
# Nothing you type is printed or written to a file in this folder. Guide: docs/SETUP.md, step 6.
set -euo pipefail
source "$(dirname "$0")/lib/common.sh"
need_config
need_n8n

echo "Meta (Facebook Page + Instagram) connection"
echo "Input stays hidden while you type the secret values."
echo
read -rp  "1/3  Meta App ID: " META_APP_ID
read -rsp "2/3  Meta App secret (hidden): " META_APP_SECRET_IN; echo
read -rsp "3/3  User token from Graph API Explorer (hidden): " META_USER_TOKEN; echo
[ -n "$META_APP_ID" ] && [ -n "$META_APP_SECRET_IN" ] && [ -n "$META_USER_TOKEN" ] || { echo "All three values are needed."; exit 1; }
export META_APP_ID META_APP_SECRET_IN META_USER_TOKEN
export GRAPH_BASE="${GRAPH_BASE:-}" META_PAGE_ID="${META_PAGE_ID:-}"

# connect-meta.mjs prints the n8n credential on stdout and talks to you on stderr.
CRED="$(JSRUN_ENV="META_APP_ID META_APP_SECRET_IN META_USER_TOKEN GRAPH_BASE META_PAGE_ID MIMI_CONFIG" jsrun scripts/lib/connect-meta.mjs)"
unset META_USER_TOKEN
printf '%s' "$CRED" | import_credentials_stdin
unset CRED
echo "Saved the Page token in n8n as the credential \"Meta Page Token\"."

# The gateway checks Meta webhook signatures with the App secret. Fill it in if .env has none yet.
if [ -f "$MIMI_ENV" ] && [ -z "$(env_value META_APP_SECRET)" ]; then
  if grep -qE '^META_APP_SECRET=' "$MIMI_ENV"; then
    JSRUN_ENV="META_APP_SECRET_IN MIMI_ENV" jsrun -e 'const fs=require("fs"),f=process.env.MIMI_ENV;fs.writeFileSync(f,fs.readFileSync(f,"utf8").replace(/^META_APP_SECRET=.*$/m,()=>"META_APP_SECRET="+process.env.META_APP_SECRET_IN))'
  else
    printf '\nMETA_APP_SECRET=%s\n' "$META_APP_SECRET_IN" >> "$MIMI_ENV"
  fi
  echo "Added META_APP_SECRET to .env. Restarting the gateway so it uses it."
  $DC up -d gateway >/dev/null 2>&1 || echo "Restart it yourself with: docker compose up -d"
fi
unset META_APP_SECRET_IN
echo
echo "Next: ./scripts/check-connections.sh"
