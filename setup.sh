#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# WAHA Bot SaaS — one-command local/production bootstrap
# Generates secure secrets, creates .env, builds and starts the stack.
# ─────────────────────────────────────────────────────────────
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
info()  { printf "${GREEN}▸${NC} %s\n" "$*"; }
warn()  { printf "${YELLOW}!${NC} %s\n" "$*"; }
fail()  { printf "${RED}✗${NC} %s\n" "$*" >&2; exit 1; }

command -v docker >/dev/null 2>&1 || fail "Docker is not installed. Install Docker Engine + Compose plugin first."
if ! docker compose version >/dev/null 2>&1; then
  fail "Docker Compose v2 is required (docker compose version failed)."
fi
if ! docker info >/dev/null 2>&1; then
  fail "Cannot talk to the Docker daemon. Start Docker (or add your user to the docker group) and retry."
fi

rand_hex() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$1"
  else
    head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

mkdir -p data uploads .sessions

if [ ! -f .env ]; then
  info "Creating .env from .env.example"
  cp .env.example .env
else
  info "Using existing .env"
fi

# Replace placeholder secrets in-place only if they are still placeholders
set_secret() {
  local key="$1" placeholder="$2" value="$3"
  if grep -q "^${key}=${placeholder}$" .env; then
    # portable in-place edit (GNU + BSD sed)
    python3 - "$key" "$value" <<'PY' 2>/dev/null || sed -i.bak "s|^${key}=${placeholder}$|${key}=${value}|" .env
import sys, pathlib
key, value = sys.argv[1], sys.argv[2]
p = pathlib.Path('.env')
text = p.read_text()
lines = []
for line in text.splitlines():
    if line.startswith(key + '='):
        lines.append(f"{key}={value}")
    else:
        lines.append(line)
p.write_text('\n'.join(lines) + '\n')
PY
  fi
}

JWT_VAL=$(grep -q '^JWT_SECRET=change-me' .env && rand_hex 32 || true)
[ -n "${JWT_VAL:-}" ] && set_secret JWT_SECRET "change-me-to-a-long-random-secret" "$JWT_VAL"

WAHA_VAL=$(grep -q '^WAHA_API_KEY=change-me' .env && rand_hex 24 || true)
[ -n "${WAHA_VAL:-}" ] && set_secret WAHA_API_KEY "change-me-waha-api-key" "$WAHA_VAL"

HOOK_VAL=$(grep -q '^WAHA_WEBHOOK_SECRET=change-me' .env && rand_hex 24 || true)
[ -n "${HOOK_VAL:-}" ] && set_secret WAHA_WEBHOOK_SECRET "change-me-webhook-secret" "$HOOK_VAL"

# Make sure uploads/data dirs are writable by container users
chmod 777 data uploads 2>/dev/null || true

info "Building and starting containers (WAHA + API + Web)…"
docker compose up -d --build

WEB_PORT=$(grep -E '^WEB_PORT=' .env | tail -1 | cut -d= -f2 || true)
WEB_PORT=${WEB_PORT:-8080}
API_PORT=$(grep -E '^API_PORT=' .env | tail -1 | cut -d= -f2 || true)
API_PORT=${API_PORT:-3000}
WAHA_PORT=$(grep -E '^WAHA_PORT=' .env | tail -1 | cut -d= -f2 || true)
WAHA_PORT=${WAHA_PORT:-3001}

info "Waiting for the API to become healthy…"
for i in $(seq 1 90); do
  if curl -fsS "http://127.0.0.1:${API_PORT}/api/health" >/dev/null 2>&1; then
    break
  fi
  if [ "$i" -eq 90 ]; then
    warn "API did not report healthy in time. Check: docker compose logs api"
  fi
  sleep 2
done

if [ -z "${NVIDIA_API_KEY:-}" ]; then
  if grep -q '^NVIDIA_API_KEY=$' .env; then
    warn "NVIDIA_API_KEY is empty in .env. Tenants can still paste their own key in the dashboard,"
    warn "or add a platform key to .env and run: docker compose up -d api"
  fi
fi

cat <<EOF

${GREEN}✔ WAHA Bot SaaS is running${NC}

  Dashboard : http://localhost:${WEB_PORT}
  API       : http://localhost:${API_PORT}/api
  WAHA API  : http://localhost:${WAHA_PORT} (protected by X-Api-Key)

Next steps:
  1. Open the dashboard and create your business account.
  2. Complete the 4-step onboarding wizard.
  3. On the "Connect WhatsApp" step click "Connect" — a WAHA session is
     created automatically and the QR code appears. Scan it in WhatsApp:
     Settings → Linked Devices → Link a Device.

Useful commands:
  docker compose logs -f api waha
  docker compose ps
  docker compose down

EOF
