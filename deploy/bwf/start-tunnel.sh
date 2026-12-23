#!/usr/bin/env bash
set -euo pipefail
RUNTIME_DIR="/Users/zacknovosad/Projects/vein/deploy/runtime"
TOKEN="$(cat "$RUNTIME_DIR/cloudflared.token")"
exec /opt/homebrew/bin/cloudflared tunnel --no-autoupdate run --token "$TOKEN"
