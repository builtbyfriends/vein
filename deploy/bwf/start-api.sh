#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
VEIN_DIR="${VEIN_DIR:-$(cd "$SCRIPT_DIR/../.." && pwd -P)}"
RUNTIME_DIR="${VEIN_RUNTIME_DIR:-$VEIN_DIR/deploy/runtime}"
BWF_DIR="${BWF_DIR:-$HOME/Projects/bwf/buildwithfriends}"

export PATH="$HOME/.local/share/vite-plus/bin:$HOME/.bun/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${PATH:-}"

cd "$BWF_DIR"
export HOST="${HOST:-127.0.0.1}"
export PORT="${PORT:-4100}"
export BWF_SYNC_DB="${BWF_SYNC_DB:-$RUNTIME_DIR/bwf-sync.sqlite}"
exec bun api-server.ts
