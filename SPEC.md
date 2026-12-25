# Vein v0 — Architecture & Protocol Specification

**Vein** is a standalone, language- and agent-agnostic control plane + edge CLI for **optimistic branchless trunk development with trustless distributed CI and context-preserving quarantine**.

Built in **Blood** (`blood-lang.org`, `v0.0.19`) so its state machine is exhaustively model-checked (`pkg/verify`), its persistence runs natively on `bsqlite`/`pg`, and its HTTP API + CLI compile to a single fast binary.

> **Security / Pre-Alpha Note:** Blood's built-in TLS and cryptography are unaudited pre-alpha. Vein terminates TLS externally (Caddy / Cloudflare Tunnel) and delegates production receipt signing/verification to standard OpenSSH keys (`ssh-keygen -Y sign` / `verify`) or outer-sandbox host keys.

---

## 1. Core Design Goals

1. **Fast Optimistic Trunk (`trunk`):** Humans and agents land 1 squashed commit per logical task straight onto trunk (`dev` in BWF) without waiting on 20-minute PR queues.
2. **Context Travels From Birth (Layer 0):** Every landing submits an immutable `ChangeBundle` containing **commits + originating conversation/intent + CI receipts**.
3. **Trustless Distributed CI (Optimistic Rollup Model):**
   * The central server **forces** agents to run Tier-1 checks on *their own compute* (laptop, Mac, container, sandbox) and push signed `CheckReceipt` proofs before admitting a change to trunk.
   * Central trusted compute verifies **rolling 5–10 minute batches** (amortizing cost across high-throughput bursts up to 84+ commits/hour) to advance **domain-scoped `lkgr` release pointers**.
   * Mismatches between an edge `PASS` receipt and a central `FAIL` receipt immediately expose environment drift, flakes, or test gaming.
4. **Clean Extraction Inside the 5–10 Minute Window:** When a Tier-2 batch fails, package-filtered bisection isolates culprit `Ck` quickly while ~90% of commits still revert cleanly.
   * **Clean + reversible:** Auto-revert `Ck` out of trunk and place its full `ChangeBundle` into **Quarantine** so trunk heals and `lkgr` keeps advancing.
   * **Entangled or irreversible (e.g., DB migration):** Hold that domain's `lkgr` and dispatch a bounded **Fix-Forward** agent instead of breaking dependent commits.
5. **Bounded Recovery + Clean HIL:** A fresh agent picks up the quarantined `ChangeBundle` (original intent + transcript + both passing-edge and failing-central receipts) with the failing test locked read-only and a hard cap of **3 attempts** before escalating to a human (**Steer / Wait / Abandon**).

---

## 2. Protocol Schemas (JSON + Git Trailers)

Every commit landed on trunk carries a trailer:
```text
Vein-Bundle: bnd_<content-hash>
```

### 2.1 `ChangeBundle`
```json
{
  "id": "bnd_0194...",
  "repo": "builtbyfriends/opencode",
  "domain": "services",
  "commit_sha": "69cfc38ad2...",
  "parent_sha": "910813eb37...",
  "tree_sha": "a1b2c3d4...",
  "test_suite_sha": "e5f60718...",
  "touched_paths": ["services/cli-runner/src/index.ts"],
  "irreversible": false,
  "context": {
    "source": "bwf-thread",
    "thread_id": "thr_41c2wn",
    "intent": "Send type=user in agentapi POST /message and wait for stable status",
    "transcript_digest": "sha256:...",
    "transcript_preview": "...",
    "author": "nvsd",
    "agent": "opencode"
  },
  "state": "admitted"
}
```

### 2.2 `CheckReceipt`
```json
{
  "id": "rcp_0194...",
  "bundle_id": "bnd_0194...",
  "check_name": "services:typecheck",
  "command": "bun turbo typecheck --filter=./services/cli-runner",
  "tree_sha": "a1b2c3d4...",
  "test_suite_sha": "e5f60718...",
  "env_fingerprint": "darwin-arm64:bun-1.4.4",
  "exit_code": 0,
  "duration_ms": 4120,
  "log_digest": "sha256:...",
  "log_tail": "...",
  "runner_id": "macbook-nvsd",
  "trust_tier": "self_reported",
  "signature": "ssh-ed25519:..."
}
```

### 2.3 Trust Tiers
| Tier | Value | Meaning | Allowed Authority |
| :--- | :--- | :--- | :--- |
| **Tier C** | `self_reported` | Signed by dev/agent CLI on edge compute | Optimistic admission to `trunk` (Tier 1) |
| **Tier B** | `harness_attested` | Signed by outer sandbox host key (unreadable by inner agent) | Fast admission to `trunk` + cross-agent proof cache |
| **Tier A** | `central_trusted` | Signed by trusted central verifier (`blacksmith`, `bwf-macos`) | **Sole tier allowed to advance `refs/lkgr/*` and trigger deploys** |

---

## 3. Formal State Machine & Safety Invariants (`vein_core`)

Exhaustively model-checked via Blood's `pkg/verify`:

### Bundle Lifecycle States
```text
PendingAdmission
  ├─► Admitted         (valid Tier-1 receipts + tree_sha + test_suite_sha + context)
  │     ├─► Verified   (CentralTrusted Tier-2 batch passed -> domain lkgr advances)
  │     ├─► Quarantined (culprit isolated + clean/reversible -> auto-reverted from trunk)
  │     │     └─► Fixing (attempts < max_attempts; failing test locked :ro)
  │     │           ├─► ReQueued  (passes failed Tier-2 + Tier-1 -> re-enters trunk)
  │     │           ├─► NeedsHil  (attempts == max_attempts OR ambiguous/HIL requested)
  │     │           ├─► Waiting   (parked on external/upstream dependency)
  │     │           └─► Abandoned (closed by human or superseded)
  │     └─► FixForward (culprit isolated BUT entangled or irreversible -> lkgr held)
  │           ├─► Verified (fix-forward commit passes Tier-2 -> lkgr resumes)
  │           └─► NeedsHil (fix-forward retry budget exhausted)
  └─► Rejected         (missing/stale receipts or weakened test_suite_sha)
```

### Machine-Checked Safety Invariants
1. **`lkgr_never_unverified`:** A domain's `lkgr` pointer NEVER equals a commit whose bundle is not `Verified` by a `CentralTrusted` receipt (or whose ancestor in the domain is currently broken/unreverted).
2. **`lkgr_monotonic`:** A domain's `lkgr` index never moves backward.
3. **`admission_requires_receipts`:** No bundle reaches `Admitted` without valid Tier-1 receipt(s) matching exact `tree_sha` and non-weakened `test_suite_sha`.
4. **`quarantine_retry_bound`:** `fix_attempts` NEVER exceeds `max_fix_attempts` (default `3`); exhausting the budget forces `NeedsHil`.
5. **`no_unsafe_revert`:** A bundle flagged `entangled` or `irreversible` NEVER transitions to `Quarantined` (auto-reverted); it MUST transition to `FixForward` while holding `lkgr`.
6. **`fraud_flag_on_divergence`:** If a `CentralTrusted` failure occurs on a check where a `SelfReported` receipt claimed `exit_code == 0` for the same `(tree_sha, check_name)`, the bundle is deterministically marked `receipt_diverged = true`.

---

## 4. Control-Plane HTTP API (`vein_server`, `@derive(http.Api)`)

| Method & Path | Purpose |
| :--- | :--- |
| `GET /health` | Liveness + SQLite check |
| `GET /train/status` | Current trunk tip, per-domain `lkgr` SHAs, pending batch size, quarantine counts |
| `POST /bundles/land` | Admission Gate: validates receipts + context; returns `admitted` or `missing_checks[]` |
| `GET /bundles/{id}` | Fetch complete `ChangeBundle` (commits + conversation + all receipts) |
| `POST /receipts` | Upload a signed `CheckReceipt` (edge, harness, or central) |
| `POST /verify/batch` | Record a `CentralTrusted` Tier-2 batch result (advances domain `lkgr` or isolates culprit) |
| `POST /train/tick` | Run a Tier-2 tick now instead of waiting for the background scheduler |
| `GET /quarantine` | List active quarantined / fix-forward / `needs_hil` bundles |
| `GET /quarantine/{id}/handoff` | What a fixing agent needs: the bundle, its receipts, and how to replay the failure |
| `POST /quarantine/{id}/transition` | Drive recovery transitions (`ClaimFix`, `FixPassed`, `FixFailed`, `EscalateHil`, `ParkWaiting`, `ResumeFromWait`, `Abandon`) |
| `POST /incidents/doomed` | Report a crash of a Doomed release, so that the change behind it is quarantined, or fixed forward if it can't be taken out |
| `POST /releases/link` | Link a Doomed release to the bundle that it was built from |
| `GET /repos` | The repos that this server governs, with the status of each |
| `POST /repos/sync` | Sync one repo, or all of them, with GitHub now |
| `POST /webhooks/github` | Signed GitHub webhooks |

---

## 5. Edge CLI (`vein_cli`)

* `vein status` — Print current trunk, per-domain `lkgr`, and quarantine queue from the server.
* `vein check --config train.json` — Detect touched domain(s) from `git diff`, run required Tier-1 checks on local compute, compute `tree_sha` + `test_suite_sha` + `env_fingerprint`, and output/upload signed `CheckReceipt` JSON.
* `vein land --intent "..." [--transcript FILE]` — Gather current commit + context bundle + local receipts and submit to `POST /bundles/land`. If checks are missing, prints exact commands to execute (or runs them automatically with `--auto-check`).
* `vein tick` — Run a Tier-2 tick now.
* `vein quarantine list | show | handoff | claim | pass | fail | hil | park | resume | abandon [<id>]` — Inspect and work quarantined bundles with full context.
* `vein hil show | approve | park | resume | abandon <id>` — Decide on a bundle that waits for a person.
* `vein incident ingest` / `vein release link` — Connect Doomed crashes and releases to bundles.
* `vein repos` / `vein sync [--repo OWNER/REPO]` — List the repos of a server, and sync them with GitHub now.
* `vein guide [topic]` — Manuals for all of these, also as `--json`.

The control plane is a binary of its own: `vein-server [--port 7420] [--db vein.sqlite]`. With `--repos-config FILE` it governs many repos, and its sync with GitHub also writes to their trunks. With `--shadow-mode`, or `shadow_mode` for one repo, it only reads from GitHub and runs the checks.

---

## 6. BWF Rollout Plan (`examples/bwf.train.json`)

* **Stage 1 (Shadow Mode):** Run `vein-server` + capture BWF commits/threads/receipts on `dev`; advance shadow `refs/lkgr/services` and `refs/lkgr/desktop` every 5–8 minutes; log dry-run culprit bisect & revertability without mutating `dev`.
* **Stage 2 (Quarantine Repair Loop):** On real Tier-2 failures (`typecheck:tsc`, `packages/desktop` guardrails/wasm), dispatch a sandboxed repair agent via `vein quarantine claim` with the full `ChangeBundle` and open a verified recovery branch + HIL card.
* **Stage 3 (Live Auto-Revert & `lkgr` Deploys):** Switch `deploy-services.yml` to `refs/lkgr/services` and `release-desktop.yml` (`bwf-macos`) to `refs/lkgr/desktop`, and enable live auto-revert-to-quarantine on `dev`.
