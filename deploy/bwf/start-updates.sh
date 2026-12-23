#!/usr/bin/env bash
set -euo pipefail
export PATH="/Users/zacknovosad/.bun/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
BWF_DIR="/Users/zacknovosad/Projects/bwf/buildwithfriends"
DOOMED_CLI="/Users/zacknovosad/Projects/doomed/packages/doomed/cli/index.ts"
RUNTIME_DIR="/Users/zacknovosad/Projects/vein/deploy/runtime"

cd "$BWF_DIR"
exec bun "$DOOMED_CLI" server \
  --host 127.0.0.1 \
  --port 4000 \
  --directory "$RUNTIME_DIR/updates" \
  --require-receipt
