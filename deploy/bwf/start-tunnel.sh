#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
VEIN_DIR="${VEIN_DIR:-$(cd "$SCRIPT_DIR/../.." && pwd -P)}"
RUNTIME_DIR="${VEIN_RUNTIME_DIR:-$VEIN_DIR/deploy/runtime}"

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${PATH:-}"
CLOUDFLARED_BIN="${CLOUDFLARED_BIN:-$(command -v cloudflared || echo /opt/homebrew/bin/cloudflared)}"
TOKEN="$(cat "$RUNTIME_DIR/cloudflared.token")"
exec "$CLOUDFLARED_BIN" tunnel --no-autoupdate run --token "$TOKEN"
