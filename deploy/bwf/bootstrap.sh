#!/usr/bin/env bash
set -euo pipefail

VEIN_DIR="${VEIN_DIR:-/Users/zacknovosad/Projects/vein}"
BWF_DIR="${BWF_DIR:-/Users/zacknovosad/Projects/bwf/buildwithfriends}"
DOOMED_CLI="${DOOMED_CLI:-/Users/zacknovosad/Projects/doomed/packages/doomed/cli/index.ts}"
RUNTIME_DIR="$VEIN_DIR/deploy/runtime"
BARE_REPO="$RUNTIME_DIR/bwf.git"
SIGNERS="$RUNTIME_DIR/allowed_signers"

mkdir -p "$RUNTIME_DIR/logs" "$RUNTIME_DIR/updates" "$RUNTIME_DIR/vein.scratch"

# 1. Create or sync bare Git repository mirroring builtbyfriends/buildwithfriends
if [ ! -d "$BARE_REPO" ]; then
  git clone --bare git@github.com:builtbyfriends/buildwithfriends.git "$BARE_REPO"
else
  git --git-dir="$BARE_REPO" fetch origin main:main --force
fi

HEAD_SHA="$(git --git-dir="$BARE_REPO" rev-parse refs/heads/main)"
if ! git --git-dir="$BARE_REPO" rev-parse --verify refs/lkgr/app >/dev/null 2>&1; then
  git --git-dir="$BARE_REPO" update-ref refs/lkgr/app "$HEAD_SHA"
fi

# 2. Mirror Vein landings on main + refs/lkgr/* + refs/context/* back to GitHub automatically
cat > "$BARE_REPO/hooks/post-receive" <<'HOOK'
#!/usr/bin/env bash
set -euo pipefail
while read -r _old _new refname; do
  case "$refname" in
    refs/heads/main|refs/lkgr/*|refs/context/*|refs/replays/*)
      git push origin "$refname:$refname" >/dev/null 2>&1 || true
      ;;
  esac
done
HOOK
chmod +x "$BARE_REPO/hooks/post-receive"

# 3. Populate allowed_signers with Doomed's Ed25519 key + local developer SSH key (if present)
{
  (cd "$BWF_DIR" && bun "$DOOMED_CLI" keys --ssh)
  if [ -f "$HOME/.ssh/id_ed25519.pub" ]; then
    echo "zack@buildwithfriends.dev $(cat "$HOME/.ssh/id_ed25519.pub")"
  fi
} > "$SIGNERS"

echo "Bootstrapped Vein runtime at $RUNTIME_DIR (HEAD=$HEAD_SHA)"
echo "Allowed signers:"
cat "$SIGNERS"
