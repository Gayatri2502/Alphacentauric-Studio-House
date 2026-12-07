#!/usr/bin/env bash
# Sets up SearXNG for Momo on this Mac. Safe to run again: keeps an existing settings.yml.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p config data
if [ ! -f config/settings.yml ]; then
  secret=$(openssl rand -hex 32)
  sed "s/__SECRET__/${secret}/" settings.template.yml > config/settings.yml
  echo "Created config/settings.yml"
fi
docker compose up -d
echo -n "Waiting for SearXNG"
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:8888/search?format=json&q=test" >/dev/null 2>&1; then echo " ready."; break; fi
  echo -n "."; sleep 2
done
echo "Add this line to agents/.env:  SEARXNG_URL=http://127.0.0.1:8888"
