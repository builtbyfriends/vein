#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
VEIN_DIR="${VEIN_DIR:-$(cd "$SCRIPT_DIR/../.." && pwd -P)}"
RUNTIME_DIR="${VEIN_RUNTIME_DIR:-$VEIN_DIR/deploy/runtime}"
BWF_DIR="${BWF_DIR:-$HOME/Projects/bwf/buildwithfriends}"
DOOMED_CLI="${DOOMED_CLI:-$HOME/Projects/doomed/packages/doomed/cli/index.ts}"

export PATH="$HOME/.local/share/vite-plus/bin:$HOME/.bun/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${PATH:-}"

cd "$BWF_DIR"
exec bun "$DOOMED_CLI" server \
  --host "${DOOMED_HOST:-127.0.0.1}" \
  --port "${DOOMED_PORT:-4000}" \
  --directory "$RUNTIME_DIR/updates" \
  --require-receipt
