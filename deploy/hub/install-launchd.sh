#!/usr/bin/env bash
# Keeps the hub, and the vein-servers that it runs, going on this Mac: at login, and again after a crash.
set -euo pipefail

APP="$(cd "$(dirname "$0")/../../app" && pwd)"
LABEL="dev.buildwithfriends.vein-hub"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$APP/.vein-hub/hub.log"
BUN="$(command -v bun)"

[ -f "$APP/hub.json" ] || { echo "Copy app/hub.example.json to app/hub.json first" >&2; exit 1; }
mkdir -p "$APP/.vein-hub" "$HOME/Library/LaunchAgents"
chmod 700 "$APP/.vein-hub"

# The central checks run with this PATH, so it needs everything that they use.
cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$BUN</string><string>hub/main.ts</string></array>
  <key>WorkingDirectory</key><string>$APP</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$PATH</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
XML

launchctl bootout "gui/$(id -u)/$LABEL" >/dev/null 2>&1 || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Started $LABEL. Its log is $LOG"
