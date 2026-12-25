# Vein

Standalone **optimistic branchless trunk, trustless distributed CI, and context-preserving quarantine** platform — written in **[Blood](https://blood-lang.org)** (`v0.0.19`) and built to validate on BWF (`builtbyfriends/opencode`) first while staying 100% repo- and agent-agnostic.

See [`SPEC.md`](SPEC.md) for the full architecture, formal invariants, HTTP protocol, and BWF rollout plan.

## Workspace Layout

* [`core/`](core/) (`vein_core`) — Zero-capability (`caps: []`) domain types (`ChangeBundle`, `CheckReceipt`, `TrainConfig`), pure admission/divergence/extraction policy, and an exhaustive **`pkg/verify` formal model** proving all 6 safety invariants across every reachable state.
* [`server/`](server/) (`vein_server`) — `@derive(http.Api)` control plane backed by Blood's native **`bsqlite`** (`sql.sqlite`), testable in-memory with `http.Call.Loopback` + `sql.sqlite.Memory`.
* [`cli/`](cli/) (`vein_cli`) — Edge CLI shim (`check`, `land`, `status`, `tick`, `incident`, `release`, `repos`, `sync`, `quarantine`, `hil`, and the self-teaching `guide`) that snapshots Git + `test_suite_sha`, captures Layer-0 conversation context, runs required Tier-1 checks on local/agent compute, signs receipts (OpenSSH `ssh-keygen -Y sign` or dev tag), and submits to the control plane.
* [`app/`](app/) — The place where people and agents use Vein: a Doomed app with an inbox of decisions, and the hub in front of each repo's `vein-server`. Written in TypeScript.
* [`harness/`](harness/) (`vein_harness`) — End-to-end Git + OpenSSH acceptance suite (`S1`–`S26`), outcome verifiers, and the `vein-sim` burst simulator & real Git history replayer (`SIM1`–`SIM2`).
* [`examples/bwf.train.json`](examples/bwf.train.json) — Concrete two-domain (`services` + `desktop`) config tuned to BWF's measured commit throughput.

## Quickstart

Requires **Blood `v0.0.19`** (`export PATH="$HOME/.blood/bin:$PATH"`):

```sh
# Run all unit tests, exhaustive pkg/verify model checks, loopback HTTP+SQLite tests,
# end-to-end acceptance specs (S1-S26), and simulator checks (SIM1-SIM2)
blood test

# Typecheck workspace
blood check

# Build standalone native binaries
blood build vein_server.main -o bin/vein-server
blood build vein_cli.main -o bin/vein
blood build vein_harness.main -o bin/vein-sim
```

### Simulate PR/Commit Bursts & Real History Replay

`vein-sim` runs real Git merges/squashes/reverts, real OpenSSH `SSHSIG` verification, real SQLite state transitions, Tier-2 batch bisection, and Quarantine recovery against an ephemeral (or `--keep`) bare repo:

```sh
# 1. Seeded chaos PR/commit simulator (clean, stale rebases, 3-commit squashes, conflicts,
#    rogue SSH keys, silent Tier-2 regressions, irreversible migrations, quarantine healing)
./bin/vein-sim chaos --commits 24 --agents 4 --batch-size 5 --fault-pct 30 --seed 42

# 2. Replay real commit cadence, domain mix, and file-overlap collisions from a Git repo
./bin/vein-sim replay --repo /Users/zacknovosad/Projects/bwf/opencode --ref origin/dev --last 25 --batch-size 5 --fault-pct 20 --seed 7

# Optional flags:
#   --keep ./sim-out   Preserve origin.git, vein.sqlite, and agent checkouts for inspection
#                      (use a real non-symlinked path on macOS rather than /tmp)
#   --json             Emit machine-readable SimReport JSON
```

### Run Locally (Live Git + SSH + Background Tier-2 Scheduler)

```sh
# 1. Create a local bare mirror & Ed25519 signing key (keeps your real repo untouched)
mkdir -p .vein-local
git clone --bare --single-branch --branch dev /Users/zacknovosad/Projects/bwf/opencode .vein-local/origin.git
ssh-keygen -q -t ed25519 -N "" -f .vein-local/dev_key
echo "dev@vein.local $(cat .vein-local/dev_key.pub)" > .vein-local/allowed_signers

# 2. Terminal 1: start the live control plane + automatic background Tier-2 scheduler
./bin/vein-server \
  -p 7420 \
  -d .vein-local/vein.sqlite \
  --repo .vein-local/origin.git \
  --config examples/bwf.train.json \
  --allowed-signers .vein-local/allowed_signers \
  --interval 60

# 3. Terminal 2: land commits from any checkout over HTTP with real SSH-signed Tier-1 checks
git clone -b dev .vein-local/origin.git .vein-local/ws
# ... make a commit inside .vein-local/ws ...
./bin/vein land \
  --server http://127.0.0.1:7420 \
  --config examples/bwf.train.json \
  --repo .vein-local/ws \
  --intent "Describe why this change exists" \
  --sign-key .vein-local/dev_key \
  --auto-check \
  --sync

# Inspect train status, manually trigger a Tier-2 tick, or triage Quarantine / HIL bundles
./bin/vein status --server http://127.0.0.1:7420
./bin/vein tick --server http://127.0.0.1:7420
./bin/vein quarantine list --server http://127.0.0.1:7420
./bin/vein hil show <bundle-id> --server http://127.0.0.1:7420
./bin/vein hil approve|park|resume|abandon <bundle-id> --server http://127.0.0.1:7420 --note "reason"
```
