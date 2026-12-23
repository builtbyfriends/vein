#!/usr/bin/env bash
set -euo pipefail
export PATH="/Users/zacknovosad/.bun/bin:/Users/zacknovosad/.blood/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
VEIN_DIR="/Users/zacknovosad/Projects/vein"
BWF_DIR="/Users/zacknovosad/Projects/bwf/buildwithfriends"
RUNTIME_DIR="$VEIN_DIR/deploy/runtime"

exec "$VEIN_DIR/bin/vein-server" \
  --port 7420 \
  --db "$RUNTIME_DIR/vein.sqlite" \
  --repo "$RUNTIME_DIR/bwf.git" \
  --config "$BWF_DIR/train.json" \
  --allowed-signers "$RUNTIME_DIR/allowed_signers" \
  --scratch "$RUNTIME_DIR/vein.scratch" \
  --interval 60 \
  --runner-id "bwf-mac-central"
