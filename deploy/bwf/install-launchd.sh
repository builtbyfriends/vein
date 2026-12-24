#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
VEIN_DIR="${VEIN_DIR:-$(cd "$SCRIPT_DIR/../.." && pwd -P)}"
RUNTIME_DIR="${VEIN_RUNTIME_DIR:-$VEIN_DIR/deploy/runtime}"
LOGS_DIR="$RUNTIME_DIR/logs"
AGENTS_DIR="$HOME/Library/LaunchAgents"
UID_NUM="$(id -u)"

# Space-separated list of services to install (defaults to all 4; override e.g. VEIN_SERVICES="vein tunnel")
SERVICES="${VEIN_SERVICES:-vein updates api tunnel}"

mkdir -p "$AGENTS_DIR" "$LOGS_DIR"

install_agent() {
  local label="$1"
  local script="$2"
  local log="$3"
  local plist="$AGENTS_DIR/${label}.plist"

  cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${SCRIPT_DIR}/${script}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>VEIN_DIR</key>
    <string>${VEIN_DIR}</string>
    <key>VEIN_RUNTIME_DIR</key>
    <string>${RUNTIME_DIR}</string>
    <key>VEIN_SHADOW_MODE</key>
    <string>${VEIN_SHADOW_MODE:-1}</string>
    <key>VEIN_DOOMED_GUI_TESTS</key>
    <string>${VEIN_DOOMED_GUI_TESTS:-0}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${LOGS_DIR}/${log}</string>
  <key>StandardErrorPath</key>
  <string>${LOGS_DIR}/${log}</string>
</dict>
</plist>
PLIST

  launchctl bootout "gui/${UID_NUM}/${label}" >/dev/null 2>&1 || true
  launchctl bootstrap "gui/${UID_NUM}" "$plist"
  launchctl kickstart -k "gui/${UID_NUM}/${label}"
  echo "Started LaunchAgent: $label"
}

for svc in $SERVICES; do
  case "$svc" in
    vein)    install_agent "dev.buildwithfriends.vein" "start-vein.sh" "vein-server.log" ;;
    updates) install_agent "dev.buildwithfriends.updates" "start-updates.sh" "doomed-server.log" ;;
    api)     install_agent "dev.buildwithfriends.api" "start-api.sh" "bwf-api.log" ;;
    tunnel)  install_agent "dev.buildwithfriends.tunnel" "start-tunnel.sh" "cloudflared.log" ;;
    *)       echo "Unknown service: $svc (expected vein|updates|api|tunnel)" >&2; exit 2 ;;
  esac
done
