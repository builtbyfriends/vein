#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
VEIN_DIR="${VEIN_DIR:-$(cd "$SCRIPT_DIR/../.." && pwd -P)}"
RUNTIME_DIR="${VEIN_RUNTIME_DIR:-$VEIN_DIR/deploy/runtime}"
BWF_DIR="${BWF_DIR:-$HOME/Projects/bwf/buildwithfriends}"
DOOMED_CLI="${DOOMED_CLI:-$HOME/Projects/doomed/packages/doomed/cli/index.ts}"
SHADOW_MODE="${VEIN_SHADOW_MODE:-1}"
BARE_REPO="$RUNTIME_DIR/bwf.git"
SIGNERS="$RUNTIME_DIR/allowed_signers"

mkdir -p "$RUNTIME_DIR/logs" "$RUNTIME_DIR/updates" "$RUNTIME_DIR/vein.scratch"

# 1. Create or sync bare Git repository mirroring builtbyfriends/buildwithfriends
if [ ! -d "$BARE_REPO" ]; then
  git clone --bare https://github.com/builtbyfriends/buildwithfriends.git "$BARE_REPO"
else
  git --git-dir="$BARE_REPO" fetch origin main:main --force
fi

HEAD_SHA="$(git --git-dir="$BARE_REPO" rev-parse refs/heads/main)"

# 2. Enforce strict GitHub Shadow Mode safety (NEVER install a pushing post-receive hook in shadow mode)
rm -f "$BARE_REPO/hooks/post-receive"
if [ "$SHADOW_MODE" = "1" ]; then
  git --git-dir="$BARE_REPO" remote set-url --push origin DISABLED-SHADOW-MODE
else
  if ! git --git-dir="$BARE_REPO" rev-parse --verify refs/lkgr/app >/dev/null 2>&1; then
    git --git-dir="$BARE_REPO" update-ref refs/lkgr/app "$HEAD_SHA"
  fi
fi

# 3. Populate allowed_signers with Doomed's Ed25519 key (if present) + local developer SSH key (if present)
{
  if [ -d "$BWF_DIR" ] && [ -f "$DOOMED_CLI" ]; then
    (cd "$BWF_DIR" && bun "$DOOMED_CLI" keys --ssh) || true
  fi
  if [ -f "$HOME/.ssh/id_ed25519.pub" ]; then
    echo "${USER:-dev}@buildwithfriends.dev $(cat "$HOME/.ssh/id_ed25519.pub")"
  fi
} > "$SIGNERS"

echo "Bootstrapped Vein runtime at $RUNTIME_DIR (HEAD=$HEAD_SHA, shadow_mode=$SHADOW_MODE)"
echo "Allowed signers:"
cat "$SIGNERS"
