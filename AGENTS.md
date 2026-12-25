# Vein (Blood v0.0.19)

Optimistic branchless trunk, trustless cryptographic receipt verification, and context-preserving quarantine control plane written in Blood.

## Boundaries & Invariants
- **`core/` (`vein_core`)** MUST keep `caps: []` — pure types, admission/divergence/extraction policy, and `pkg/verify` formal invariants only (zero ambient I/O).
- **`server/` (`vein_server`)** implements `@derive(http.Api)` + `bsqlite`, tested in-memory via `http.Call.Loopback` + `sql.sqlite.Memory`.
- **`cli/` (`vein_cli`)** owns `check`, `land`, `status`, `tick`, `incident`, `release`, `repos`, `sync`, `quarantine`, `hil`, and self-teaching `guide`.
- **`harness/` (`vein_harness`)** holds E2E Git/SSH/Doomed/Blood specs (`S1`–`S26`) and `vein-sim`.
- Never relax Ed25519 `SSHSIG` verification (`allow_unsigned_dev: false` in production) or auto-revert `irreversible_paths`.
- Export `VEIN_BUNDLE_ID`, `VEIN_CHECK_NAME`, `VEIN_TREE_SHA`, `VEIN_TEST_SUITE_SHA`, `VEIN_RUNNER_ID` whenever `execute_check` runs a command.

## Dev Loop (Do-Confirm Before Shipping)
Ensure `export PATH="$HOME/.blood/bin:$PATH"`:
1. `blood check` — fast `k2`-cached typecheck (`ok: check`).
2. `blood test` — run unit, formal `pkg/verify`, loopback HTTP+SQLite, and `S1`–`S26` specs (`SIM2` uses a portable fixture or `$VEIN_SIM2_REPO`).
3. Rebuild standalone binaries when `cli/` or `server/` changes:
   - `blood build vein_cli.main -o bin/vein`
   - `blood build vein_server.main -o bin/vein-server`
   - `blood build vein_harness.main -o bin/vein-sim`
4. Verify self-teaching CLI JSON contract: `./bin/vein guide --json`.

## Landing Changes
Changes to this repo land through Vein, not pull requests. Commit on `main`, then:

```sh
vein land --server https://vein.buildwithfriends.dev --config <this repo's train.json> --domain blood --intent "<what and why>" --sign-key ~/.ssh/id_ed25519 --auto-check --sync
```

- Vein pushes the landed commit to GitHub `main`, then runs the full tests. A change that fails them can be reverted automatically.
- The signing key must be in the server's `allowed_signers`.
- The transcript is pushed to GitHub as `refs/context/<bundle>`, and this repo is public. Never put secrets or private conversations in `--transcript`.

## Topic Index (Self-Teaching CLI)
Run `vein guide <topic> --json` (or `blood guide` for Blood language docs) instead of guessing:

| Topic | Command | Covers |
| :--- | :--- | :--- |
| Workflow | `vein guide workflow` | Two-tier optimistic trunk, Tier-1 -> Tier-2 -> LKGR/quarantine |
| Landing | `vein guide land` | `vein land`, `--doomed-receipt`, `--auto-check`, `--sync` |
| Receipts | `vein guide receipts` | `doomed`, `blood-k2`, `shell` SSHSIG binding & divergence |
| Config | `vein guide config` | `train.json` domains, `lkgr_ref`, `irreversible_paths` |
| Quarantine | `vein guide quarantine` | Handoffs, `replay_artifact`, claim/pass/fail/HIL transitions |
| Incidents | `vein guide incidents` | `vein incident ingest` for live Doomed canary crash rollbacks |
| Blood | `vein guide blood` | Workspace crate rules, `k2` store verdicts, binary builds |
| CLI | `vein guide cli` | Subcommand matrix, stdout/stderr separation, exit codes |

Key local specs & configs: `SPEC.md`, `examples/doomed.train.json`, `examples/blood.train.json`, `examples/bwf.train.json`.
