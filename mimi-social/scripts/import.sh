#!/usr/bin/env bash
# Loads Mimi's workflows (and your credentials, if credentials/credentials.json exists) into n8n.
# Safe to re-run: workflows and credentials are matched by id and updated in place.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "Create .env first: cp .env.example .env  (then fill it in)"; exit 1; }
[ -f config/mimi.config.json ] || { echo "Create config: cp config/mimi.config.example.json config/mimi.config.json"; exit 1; }
# Read the port settings from .env (defaults match docker-compose.yml)
N8N_HOST_PORT=$(grep -E '^N8N_HOST_PORT=' .env | cut -d= -f2); N8N_HOST_PORT=${N8N_HOST_PORT:-5678}
MIMI_REVIEW_PORT=$(grep -E '^MIMI_REVIEW_PORT=' .env | cut -d= -f2); MIMI_REVIEW_PORT=${MIMI_REVIEW_PORT:-8080}
docker compose up -d --build
echo "Waiting for n8n..."
for i in $(seq 1 90); do curl -sf "http://127.0.0.1:${N8N_HOST_PORT}/healthz/readiness" >/dev/null && break; sleep 2; done
sleep 5
if [ -f credentials/credentials.json ]; then
  docker compose exec -T n8n n8n import:credentials --input=/import/credentials/credentials.json
fi
# Adds any missing credential with the id and settings the workflows expect (never overwrites one).
./scripts/add-credential-slots.sh
docker compose exec -T n8n n8n import:workflow --separate --input=/import/workflows
echo
echo "Done. Open n8n:  http://localhost:${N8N_HOST_PORT}   Review page:  http://localhost:${MIMI_REVIEW_PORT}"
