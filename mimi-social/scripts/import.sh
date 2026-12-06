#!/usr/bin/env bash
# Loads Mimi's workflows (and your credentials, if credentials/credentials.json exists) into n8n.
# Safe to re-run: workflows and credentials are matched by id and updated in place.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "Create .env first: cp .env.example .env  (then fill it in)"; exit 1; }
[ -f config/mimi.config.json ] || { echo "Create config: cp config/mimi.config.example.json config/mimi.config.json"; exit 1; }
docker compose up -d --build
echo "Waiting for n8n..."
for i in $(seq 1 90); do curl -sf http://127.0.0.1:5678/healthz/readiness >/dev/null && break; sleep 2; done
sleep 5
if [ -f credentials/credentials.json ]; then
  docker compose exec -T n8n n8n import:credentials --input=/import/credentials/credentials.json
else
  echo "No credentials/credentials.json: add credentials in the n8n UI instead (docs/SETUP.md, step 6)."
fi
docker compose exec -T n8n n8n import:workflow --separate --input=/import/workflows
echo
echo "Done. Open n8n:  http://localhost:5678   Review page:  http://localhost:8080"
