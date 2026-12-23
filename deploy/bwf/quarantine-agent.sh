#!/usr/bin/env bash
# Pluggable Quarantine recovery agent wrapper for Vein (`--quarantine-agent`).
# Materializes the 3-part Vein handoff JSON + deterministic Doomed `repro.jsonl` recording,
# invokes the configured coding agent CLI, and cleans `.vein-handoff/` before Vein commits.
set -euo pipefail

HANDOFF_SRC="${1:?usage: quarantine-agent.sh <handoff.json>}"
WORKDIR=".vein-handoff"
mkdir -p "$WORKDIR"
cleanup() {
  rm -rf "$WORKDIR"
}
trap cleanup EXIT

cp "$HANDOFF_SRC" "$WORKDIR/handoff.json"

python3 - "$WORKDIR/handoff.json" "$WORKDIR/repro.jsonl" "$WORKDIR/prompt.md" <<'PY'
import json, sys, pathlib

handoff_path, replay_path, prompt_path = sys.argv[1], sys.argv[2], sys.argv[3]
data = json.loads(pathlib.Path(handoff_path).read_text(encoding="utf-8"))
bundle = data.get("bundle", {})
ctx = bundle.get("context", {})
replay = (data.get("replay_artifact") or "").strip()
central = data.get("central_failure_receipt") or {}

if replay:
    pathlib.Path(replay_path).write_text(replay + "\n", encoding="utf-8")

lines = [
    f"# Vein Quarantine Repair Task — Bundle `{bundle.get('id', '')}`",
    "",
    f"- **Repo / Domain:** `{bundle.get('repo', '')}` / `{bundle.get('domain', '')}`",
    f"- **Original Intent:** {ctx.get('intent', '')}",
    f"- **Locked Test Suite SHA:** `{data.get('locked_test_suite_sha', '')}` (DO NOT modify or weaken any test/check files; Vein will reject test edits.)",
    "",
    "## Original Conversation Transcript",
    "```text",
    (data.get("original_transcript") or ctx.get("transcript_preview") or "").strip(),
    "```",
    "",
    "## Central Failure Receipt",
    f"- Check: `{central.get('check_name', '')}` (exit `{central.get('exit_code', '')}`)",
    "```text",
    (central.get("log_tail") or "").strip(),
    "```",
    "",
    "## Culprit Diff",
    "```diff",
    (data.get("culprit_diff") or "").strip()[:8000],
    "```",
]
if replay:
    lines += [
        "",
        "## Deterministic Crash Recording",
        f"Saved at `{replay_path}`. Reproduce locally with `doomed open {replay_path}`.",
    ]
lines += [
    "",
    "Fix the root cause cleanly while preserving the original user intent and leaving all locked test/check files untouched.",
]
pathlib.Path(prompt_path).write_text("\n".join(lines) + "\n", encoding="utf-8")
PY

export VEIN_HANDOFF_JSON="$WORKDIR/handoff.json"
export VEIN_PROMPT_FILE="$WORKDIR/prompt.md"
if [ -f "$WORKDIR/repro.jsonl" ]; then
  export VEIN_REPLAY_PATH="$WORKDIR/repro.jsonl"
else
  export VEIN_REPLAY_PATH=""
fi

if [ -n "${VEIN_AGENT_CMD:-}" ]; then
  bash -c "$VEIN_AGENT_CMD" -- "$VEIN_HANDOFF_JSON" "$VEIN_PROMPT_FILE" "$VEIN_REPLAY_PATH"
elif command -v opencode >/dev/null 2>&1; then
  opencode run "$(cat "$VEIN_PROMPT_FILE")"
elif command -v claude >/dev/null 2>&1; then
  claude -p "$(cat "$VEIN_PROMPT_FILE")" --allowedTools Edit,Write,Read,Bash
else
  echo "quarantine-agent: no coding agent configured (set VEIN_AGENT_CMD or install opencode/claude)" >&2
  exit 1
fi
