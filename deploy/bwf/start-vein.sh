#!/usr/bin/env bash
set -euo pipefail
export PATH="/Users/zacknovosad/.bun/bin:/Users/zacknovosad/.blood/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
VEIN_DIR="/Users/zacknovosad/Projects/vein"
BWF_DIR="/Users/zacknovosad/Projects/bwf/buildwithfriends"
RUNTIME_DIR="$VEIN_DIR/deploy/runtime"

EXTRA_ARGS=(
  --doomed-updates-url "${DOOMED_UPDATES_URL:-http://127.0.0.1:4000}"
)
if [ -n "${DOOMED_PUBLISH_TOKEN:-}" ]; then
  EXTRA_ARGS+=(--doomed-publish-token "$DOOMED_PUBLISH_TOKEN")
fi
if [ "${VEIN_ENABLE_QUARANTINE_AGENT:-1}" = "1" ] && [ -x "$VEIN_DIR/deploy/bwf/quarantine-agent.sh" ]; then
  EXTRA_ARGS+=(--quarantine-agent "$VEIN_DIR/deploy/bwf/quarantine-agent.sh")
fi

exec "$VEIN_DIR/bin/vein-server" \
  --port 7420 \
  --db "$RUNTIME_DIR/vein.sqlite" \
  --repo "$RUNTIME_DIR/bwf.git" \
  --config "$BWF_DIR/train.json" \
  --allowed-signers "$RUNTIME_DIR/allowed_signers" \
  --scratch "$RUNTIME_DIR/vein.scratch" \
  --interval 60 \
  --runner-id "bwf-mac-central" \
  "${EXTRA_ARGS[@]}"
