#!/usr/bin/env bash
# MCPify on one EC2 box. Run from the repo root on the server:
#   ./infra/deploy.sh up       build + start everything (first time: 10-15 min)
#   ./infra/deploy.sh status   containers + a health check of every public URL
#   ./infra/deploy.sh logs     follow the logs (Ctrl+C to stop following)
#   ./infra/deploy.sh update   git pull + rebuild + restart
#   ./infra/deploy.sh reset    demo tools back to v1 (before every rehearsal)
#   ./infra/deploy.sh hub-demo demo users, community tools and Q&A in the Hub (once; fictional data)
#   ./infra/deploy.sh repoint  after a DOMAIN change: saved tools and Hub links point at the new portal addresses
#   ./infra/deploy.sh down     stop everything (data is kept)
# If the deployment fails, nothing changes on the laptops: run `pnpm demo` there as usual (localhost).
set -euo pipefail
cd "$(dirname "$0")/.."
COMPOSE=(docker compose -f infra/docker-compose.prod.yml --env-file .env)
[ "$(id -u)" -eq 0 ] || COMPOSE=(sudo "${COMPOSE[@]}")

check_env() {
  [ -f .env ] || { echo "No .env: run  cp .env.aws.example .env  and fill it in."; exit 1; }
  set -a; . ./.env; set +a
  local bad=0
  for v in DOMAIN POSTGRES_PASSWORD LAB_TOKEN; do [ -n "${!v:-}" ] || { echo "missing $v in .env"; bad=1; }; done
  [ "${LAB_TOKEN:-}" != "changeme" ] || { echo "LAB_TOKEN must not be 'changeme' on a public box"; bad=1; }
  [ "${POSTGRES_PASSWORD:-}" != "mcpify" ] || { echo "POSTGRES_PASSWORD must not be 'mcpify' on a public box"; bad=1; }
  [ "$bad" -eq 0 ] || exit 1
  [ -n "${GITHUB_CLIENT_ID:-}" ] || echo "note: no GITHUB_CLIENT_ID: Hub sign-in is off until you add the GitHub OAuth app (infra/README.md step 8)."
  [ -n "${ANTHROPIC_API_KEY:-}${AWS_ACCESS_KEY_ID:-}" ] || echo "note: no LLM key: everything still works with the non-AI fallbacks."
}

status() {
  "${COMPOSE[@]}" ps
  set -a; . ./.env; set +a
  for u in "https://api.$DOMAIN/health" "https://app.$DOMAIN/" "https://hub.$DOMAIN/" "https://mcp.$DOMAIN/" "https://scholarship.$DOMAIN/" "https://fees.$DOMAIN/" "https://buspass.$DOMAIN/" "https://shop.$DOMAIN/"; do
    printf '%-45s %s\n' "$u" "$(curl -s -o /dev/null -m 15 -w '%{http_code}' "$u" || echo down)"
  done
}

case "${1:-}" in
  up) check_env; shift; "${COMPOSE[@]}" "$@" up -d --build; echo; echo "Started. HTTPS certificates take ~1 min the first time; then: ./infra/deploy.sh status" ;;
  update) check_env; git pull --ff-only; "${COMPOSE[@]}" up -d --build ;;
  status) status ;;
  logs) "${COMPOSE[@]}" logs -f --tail=100 ;;
  reset) "${COMPOSE[@]}" exec api pnpm --filter @mcpify/api demo:reset ;;
  hub-demo) "${COMPOSE[@]}" exec api pnpm --filter @mcpify/api hub:demo ;;
  repoint) "${COMPOSE[@]}" exec api pnpm --filter @mcpify/api repoint ;;
  down) "${COMPOSE[@]}" down ;;
  *) sed -n '2,11p' "$0"; exit 1 ;;
esac
