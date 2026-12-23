#!/usr/bin/env bash
set -euo pipefail

SCRIPTS_DIR="/Users/zacknovosad/Projects/vein/deploy/bwf"
LOGS_DIR="/Users/zacknovosad/Projects/vein/deploy/runtime/logs"
AGENTS_DIR="$HOME/Library/LaunchAgents"
UID_NUM="$(id -u)"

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
    <string>${SCRIPTS_DIR}/${script}</string>
  </array>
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

install_agent "dev.buildwithfriends.vein" "start-vein.sh" "vein-server.log"
install_agent "dev.buildwithfriends.updates" "start-updates.sh" "doomed-server.log"
install_agent "dev.buildwithfriends.api" "start-api.sh" "bwf-api.log"
install_agent "dev.buildwithfriends.tunnel" "start-tunnel.sh" "cloudflared.log"
