#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
VEIN_DIR="${VEIN_DIR:-$(cd "$SCRIPT_DIR/../.." && pwd -P)}"
RUNTIME_DIR="${VEIN_RUNTIME_DIR:-$VEIN_DIR/deploy/runtime}"
BWF_DIR="${BWF_DIR:-$HOME/Projects/bwf/buildwithfriends}"

export PATH="$HOME/.local/share/vite-plus/bin:$HOME/.bun/bin:$HOME/.blood/bin:$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${PATH:-}"

if [ -z "${VEIN_ENV_FILE:-}" ]; then
  if [ -e "$HOME/Projects/bwf/env" ]; then
    export VEIN_ENV_FILE="$HOME/Projects/bwf/env"
  elif [ -e "$RUNTIME_DIR/env" ]; then
    export VEIN_ENV_FILE="$RUNTIME_DIR/env"
  fi
fi
export VEIN_GH_CLI_FALLBACK="${VEIN_GH_CLI_FALLBACK:-1}"

PORT="${VEIN_PORT:-7420}"
INTERVAL="${VEIN_INTERVAL:-60}"
RUNNER_ID="${VEIN_RUNNER_ID:-$(hostname -s)-central}"
SHADOW_MODE="${VEIN_SHADOW_MODE:-1}"

EXTRA_ARGS=(
  --github-app-helper "$VEIN_DIR/deploy/bwf/github-app.ts"
)
if [ "$SHADOW_MODE" = "1" ]; then
  EXTRA_ARGS+=(--shadow-mode)
fi
if [ -n "${DOOMED_PUBLISH_TOKEN:-}" ]; then
  EXTRA_ARGS+=(--doomed-publish-token "$DOOMED_PUBLISH_TOKEN")
fi
if [ "$SHADOW_MODE" != "1" ] && [ "${VEIN_ENABLE_QUARANTINE_AGENT:-1}" = "1" ] && [ -x "$VEIN_DIR/deploy/bwf/quarantine-agent.sh" ]; then
  EXTRA_ARGS+=(--quarantine-agent "$VEIN_DIR/deploy/bwf/quarantine-agent.sh")
fi

if [ -f "$RUNTIME_DIR/repos.json" ]; then
  exec "$VEIN_DIR/bin/vein-server" \
    --port "$PORT" \
    --db "$RUNTIME_DIR/vein.sqlite" \
    --repos-config "$RUNTIME_DIR/repos.json" \
    --allowed-signers "$RUNTIME_DIR/allowed_signers" \
    --scratch "$RUNTIME_DIR/vein.scratch" \
    --interval "$INTERVAL" \
    --runner-id "$RUNNER_ID" \
    --require-auth \
    "${EXTRA_ARGS[@]}"
fi

exec "$VEIN_DIR/bin/vein-server" \
  --port "$PORT" \
  --db "$RUNTIME_DIR/vein.sqlite" \
  --repo "$RUNTIME_DIR/bwf.git" \
  --config "$BWF_DIR/train.json" \
  --allowed-signers "$RUNTIME_DIR/allowed_signers" \
  --scratch "$RUNTIME_DIR/vein.scratch" \
  --interval "$INTERVAL" \
  --runner-id "$RUNNER_ID" \
  --doomed-updates-url "${DOOMED_UPDATES_URL:-http://127.0.0.1:4000}" \
  --upstream-remote origin \
  "${EXTRA_ARGS[@]}"
