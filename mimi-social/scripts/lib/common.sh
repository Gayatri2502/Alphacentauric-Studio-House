# Shared helpers for Mimi's scripts. Source it from a script in scripts/.
# Overrides (used by the e2e test): MIMI_COMPOSE, MIMI_CONFIG, MIMI_ENV, MIMI_N8N_URL.
MIMI_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$MIMI_DIR"
DC="${MIMI_COMPOSE:-docker compose}"
export MIMI_CONFIG="${MIMI_CONFIG:-config/mimi.config.json}"
export MIMI_ENV="${MIMI_ENV:-.env}"

env_value() { [ -f "$MIMI_ENV" ] && grep -E "^$1=" "$MIMI_ENV" | tail -1 | cut -d= -f2- || true; }

# Run Node: this computer's node if installed, otherwise the node:22-alpine image Mimi already uses.
# JSRUN_ENV lists the environment variables to pass through.
jsrun() {
  if command -v node >/dev/null 2>&1; then
    node "$@"
  else
    local args=()
    for v in ${JSRUN_ENV:-}; do args+=(-e "$v"); done
    # ${args[@]+...} keeps macOS's bash 3.2 happy when the list is empty.
    docker run --rm -i ${args[@]+"${args[@]}"} -v "$MIMI_DIR":/w -w /w node:22-alpine node "$@"
  fi
}

need_config() {
  [ -f "$MIMI_CONFIG" ] || { echo "Missing $MIMI_CONFIG. Run: cp config/mimi.config.example.json config/mimi.config.json"; exit 1; }
}

# Wait until Mimi's n8n answers, or stop with a hint.
need_n8n() {
  local port url
  port="$(env_value N8N_HOST_PORT)"; port="${port:-5678}"
  url="${MIMI_N8N_URL:-http://127.0.0.1:$port}"
  for _ in $(seq 1 30); do curl -sf "$url/healthz/readiness" >/dev/null && return 0; sleep 2; done
  echo "Mimi's n8n is not answering at $url. Start it with: docker compose up -d"; exit 1
}

# Import credentials JSON read from stdin. The file only exists inside the n8n container,
# readable by n8n alone, and is deleted right after the import.
import_credentials_stdin() {
  $DC exec -T n8n sh -c 'umask 077; f=/tmp/mimi-cred-$$.json; cat > "$f"; n8n import:credentials --input="$f" >/dev/null; s=$?; rm -f "$f"; exit $s'
}
