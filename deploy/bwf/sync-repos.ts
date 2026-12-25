#!/usr/bin/env bun
/**
 * Discovers all active `builtbyfriends/*` and `nvsd/*` repos and the listed ManyAve repos (via Build With Friends GitHub App
 * `buildwf` + 1Password, with optional `gh` fallback), bootstraps read-only bare mirrors under
 * `deploy/runtime/repos/`, generates REAL per-repo `train.json` configs (zero fake/dummy checks),
 * marks empty or test-less repos `unconfigured`/`skipped`, never pre-seeds unverified `refs/lkgr/*`,
 * and starts new repos in strict GitHub Shadow Mode (`shadow_mode: true`, disarmed `post-receive`
 * hooks, disabled git pushurl). A repo already in `repos.json` keeps the mode it has there. Writes `deploy/runtime/repos.json` for multi-repo `vein-server`.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const VEIN_DIR = process.env.VEIN_DIR ?? resolve(import.meta.dir, "../..");
const RUNTIME_DIR = process.env.VEIN_RUNTIME_DIR ?? join(VEIN_DIR, "deploy/runtime");
const REPOS_DIR = join(RUNTIME_DIR, "repos");
const CONFIGS_DIR = join(RUNTIME_DIR, "configs");
const GH_HELPER = join(VEIN_DIR, "deploy/bwf/github-app.ts");
const REGISTRY_PATH = join(RUNTIME_DIR, "repos.json");

const currentModes = new Map<string, boolean>(
  existsSync(REGISTRY_PATH)
    ? (JSON.parse(readFileSync(REGISTRY_PATH, "utf8")) as { repos: { repo: string; shadow_mode: boolean }[] }).repos.map(
        (r) => [r.repo.toLowerCase(), r.shadow_mode],
      )
    : [],
);

/** Which repos land through Vein is chosen per repo in `repos.json`; a repo that isn't there yet only watches GitHub. */
function shadowMode(fullName: string): boolean {
  return currentModes.get(fullName.toLowerCase()) ?? true;
}

mkdirSync(REPOS_DIR, { recursive: true });
mkdirSync(CONFIGS_DIR, { recursive: true });

interface DiscoveredRepo {
  full_name: string;
  private: boolean;
  default_branch: string;
  clone_url: string;
  source: "buildwf-app" | "gh-cli";
}

interface CheckSpec {
  name: string;
  command: string;
}

interface DomainConfig {
  name: string;
  lkgr_ref: string;
  paths: string[];
  tier1_checks: CheckSpec[];
  tier2_checks: CheckSpec[];
}

interface TrainConfig {
  repo: string;
  trunk: string;
  max_fix_attempts: number;
  batch_window_seconds: number;
  batch_max_commits: number;
  irreversible_paths: string[];
  domains: DomainConfig[];
  shadow_mode: boolean;
  unconfigured: boolean;
  unconfigured_reason: string;
}

const EXCLUDED_REPOS = new Set(["builtbyfriends/archive", "nvsd/archive"]);
function isExcludedRepo(fullName: string): boolean {
  const lower = fullName.toLowerCase();
  return EXCLUDED_REPOS.has(lower) || lower.endsWith("/archive");
}

/** The ManyAve repos in Vein; its other repos stay out. */
const MANYAVE_REPOS = new Set(["manyave/manyave", "manyave/v1", "manyave/avenues"]);

const byName = new Map<string, DiscoveredRepo>();

// 1. Primary discovery: Build With Friends GitHub App (`buildwf`) via 1Password env
const appDisc = Bun.spawnSync(["bun", GH_HELPER, "discover"]);
if (appDisc.exitCode === 0) {
  const list = JSON.parse(appDisc.stdout.toString()) as Array<{
    full_name: string;
    private: boolean;
    default_branch: string;
    clone_url: string;
  }>;
  for (const r of list) {
    if (isExcludedRepo(r.full_name)) continue;
    byName.set(r.full_name.toLowerCase(), {
      full_name: r.full_name,
      private: Boolean(r.private),
      default_branch: r.default_branch || "main",
      clone_url: r.clone_url || `https://github.com/${r.full_name}.git`,
      source: "buildwf-app",
    });
  }
} else {
  console.error("Warning: buildwf App discovery failed:", appDisc.stderr.toString().trim());
}

// 2. Supplement with `gh` for any active repos not yet returned by `buildwf` (including empty repos so they show as skipped)
for (const owner of ["builtbyfriends", "nvsd", "ManyAve"]) {
  const ghRes = Bun.spawnSync([
    "gh",
    "repo",
    "list",
    owner,
    "--limit",
    "100",
    "--json",
    "nameWithOwner,isPrivate,isArchived,defaultBranchRef",
  ]);
  if (ghRes.exitCode !== 0) continue;
  const list = JSON.parse(ghRes.stdout.toString()) as Array<{
    nameWithOwner: string;
    isPrivate: boolean;
    isArchived: boolean;
    defaultBranchRef?: { name?: string } | null;
  }>;
  for (const r of list) {
    if (r.isArchived) continue;
    if (isExcludedRepo(r.nameWithOwner)) continue;
    const key = r.nameWithOwner.toLowerCase();
    if (owner === "ManyAve" && !MANYAVE_REPOS.has(key)) continue;
    if (!byName.has(key)) {
      byName.set(key, {
        full_name: r.nameWithOwner,
        private: Boolean(r.isPrivate),
        default_branch: r.defaultBranchRef?.name || "main",
        clone_url: `https://github.com/${r.nameWithOwner}.git`,
        source: "gh-cli",
      });
    }
  }
}

function mintToken(fullName: string): string {
  const res = Bun.spawnSync(["bun", GH_HELPER, "token", fullName], {
    env: { ...process.env, VEIN_GH_CLI_FALLBACK: "1" },
  });
  return res.exitCode === 0 ? res.stdout.toString().trim() : "";
}

function runGitAuth(args: string[], token: string, cwd?: string) {
  if (!token) return Bun.spawnSync(["git", ...args], { cwd });
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return Bun.spawnSync(["git", "-c", `http.extraheader=AUTHORIZATION: basic ${basic}`, ...args], { cwd });
}

function readMirrorFile(barePath: string, branch: string, relPath: string): string | null {
  const res = Bun.spawnSync(["git", "--git-dir", barePath, "show", `refs/heads/${branch}:${relPath}`]);
  if (res.exitCode !== 0) return null;
  return res.stdout.toString();
}

function listMirrorTopFiles(barePath: string, branch: string): Set<string> {
  const res = Bun.spawnSync(["git", "--git-dir", barePath, "ls-tree", "--name-only", `refs/heads/${branch}`]);
  if (res.exitCode !== 0) return new Set();
  return new Set(res.stdout.toString().split(/\r?\n/).filter(Boolean));
}

function enforceShadowSafety(barePath: string, shadow: boolean) {
  // Remove any post-receive hook that could mirror refs/heads/* back to GitHub
  const hook = join(barePath, "hooks/post-receive");
  if (existsSync(hook)) rmSync(hook);
  if (shadow) {
    // Hard-block git push from inside the bare mirror
    Bun.spawnSync(["git", "--git-dir", barePath, "remote", "set-url", "--push", "origin", "DISABLED-SHADOW-MODE"]);
  }
}

function makeUnconfiguredConfig(repo: DiscoveredRepo, reason: string): TrainConfig {
  return {
    repo: repo.full_name,
    trunk: repo.default_branch,
    max_fix_attempts: 3,
    batch_window_seconds: 300,
    batch_max_commits: 6,
    irreversible_paths: [],
    domains: [
      {
        name: "default",
        lkgr_ref: "refs/lkgr/default",
        paths: ["**"],
        tier1_checks: [],
        tier2_checks: [],
      },
    ],
    shadow_mode: shadowMode(repo.full_name),
    unconfigured: true,
    unconfigured_reason: reason,
  };
}

// Doomed splits pure headless suites (`bun run test:headless`) from OS-window/native-FFI suites (`bun run test:window`).
// Run `test:headless` by default (zero pop-up windows on a personal Mac); set VEIN_DOOMED_GUI_TESTS=1 on Mothership for both.
const DOOMED_TEST_CMD =
  '([ -d node_modules ] || bun install --frozen-lockfile) && ' +
  'if [ "${VEIN_DOOMED_GUI_TESTS:-0}" = "1" ]; then bun run test:headless && bun run test:window; else bun run test:headless; fi';

function buildRepoTrainConfig(repo: DiscoveredRepo, barePath: string): TrainConfig {
  const topFiles = listMirrorTopFiles(barePath, repo.default_branch);
  if (topFiles.size === 0) {
    return makeUnconfiguredConfig(repo, `empty repository tree on ${repo.default_branch} (0 files)`);
  }

  // 1. Honor a repo's committed `train.json` if it defines real tier2_checks
  const embeddedRaw = readMirrorFile(barePath, repo.default_branch, "train.json");
  if (embeddedRaw && embeddedRaw.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(embeddedRaw) as Partial<TrainConfig>;
      const domains = Array.isArray(parsed.domains) ? parsed.domains : [];
      const hasRealChecks = domains.some((d) => Array.isArray(d.tier2_checks) && d.tier2_checks.length > 0);
      if (hasRealChecks) {
        return {
          repo: repo.full_name,
          trunk: parsed.trunk || repo.default_branch,
          max_fix_attempts: parsed.max_fix_attempts ?? 3,
          batch_window_seconds: parsed.batch_window_seconds ?? 300,
          batch_max_commits: parsed.batch_max_commits ?? 6,
          irreversible_paths: parsed.irreversible_paths ?? [],
          domains,
          shadow_mode: shadowMode(repo.full_name),
          unconfigured: false,
          unconfigured_reason: "",
        };
      }
    } catch {
      // Fall through to explicit rules below
    }
  }

  // 2. Explicit real checks for known BWF & personal repos
  switch (repo.full_name) {
    case "builtbyfriends/vein":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: ["package.lock", "workspace.blood"],
        domains: [
          {
            name: "blood",
            lkgr_ref: "refs/lkgr/blood",
            paths: ["core/**", "server/**", "cli/**", "harness/**"],
            tier1_checks: [{ name: "blood:check", command: "blood --json check" }],
            tier2_checks: [
              { name: "blood:check", command: "blood --json check" },
              { name: "blood:test", command: "blood --json test" },
            ],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "builtbyfriends/doomed":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 5,
        irreversible_paths: ["releases/state.json"],
        domains: [
          {
            name: "framework",
            lkgr_ref: "refs/lkgr/framework",
            paths: ["**"],
            tier1_checks: [
              { name: "doomed:structure", command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun run check:structure" },
              { name: "doomed:doc-lint", command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun run doc:lint" },
            ],
            tier2_checks: [
              { name: "doomed:test", command: DOOMED_TEST_CMD },
              { name: "doomed:structure", command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun run check:structure" },
              { name: "doomed:doc-lint", command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun run doc:lint" },
            ],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "builtbyfriends/glim":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: [],
        domains: [
          {
            name: "glim",
            lkgr_ref: "refs/lkgr/glim",
            paths: ["**"],
            tier1_checks: [
              { name: "glim:typecheck", command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun run typecheck" },
            ],
            tier2_checks: [
              { name: "glim:test", command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun test" },
              { name: "glim:typecheck", command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun run typecheck" },
            ],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "builtbyfriends/seven-years":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: [],
        domains: [
          {
            name: "app",
            lkgr_ref: "refs/lkgr/app",
            paths: ["**"],
            tier1_checks: [
              {
                name: "seven-years:test",
                command: "([ -d vendor/doomed ] && [ -d node_modules ] || bun run setup) && bun run test",
              },
            ],
            tier2_checks: [
              {
                name: "seven-years:test",
                command: "([ -d vendor/doomed ] && [ -d node_modules ] || bun run setup) && bun run test",
              },
              {
                name: "seven-years:check",
                command: "([ -d vendor/doomed ] && [ -d node_modules ] || bun run setup) && bun run check",
              },
            ],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "builtbyfriends/opencode":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 360,
        batch_max_commits: 6,
        irreversible_paths: ["packages/bwf-core/migrations/**", "packages/bwf-core/drizzle/**"],
        domains: [
          {
            name: "services",
            lkgr_ref: "refs/lkgr/services",
            paths: ["services/**", "packages/bwf-*/**", "bun.lock"],
            tier1_checks: [
              {
                name: "services:lint",
                command: "([ -d node_modules ] || bun install --frozen-lockfile --ignore-scripts) && bun run lint",
              },
              {
                name: "services:typecheck",
                command:
                  "([ -d node_modules ] || bun install --frozen-lockfile --ignore-scripts) && bun turbo typecheck --filter='./services/*' --filter='./packages/bwf-*' --concurrency=3",
              },
            ],
            tier2_checks: [
              {
                name: "services:lint",
                command: "([ -d node_modules ] || bun install --frozen-lockfile --ignore-scripts) && bun run lint",
              },
              {
                name: "services:typecheck",
                command:
                  "([ -d node_modules ] || bun install --frozen-lockfile --ignore-scripts) && bun turbo typecheck --filter='./services/*' --filter='./packages/bwf-*' --concurrency=3",
              },
              {
                name: "services:test",
                command:
                  "([ -d node_modules ] || bun install --frozen-lockfile --ignore-scripts) && GITHUB_ACTIONS=false bun turbo test --filter='./services/*' --filter='./packages/bwf-*' --concurrency=3",
              },
            ],
          },
          {
            name: "desktop",
            lkgr_ref: "refs/lkgr/desktop",
            paths: ["packages/desktop/**", ".github/release/**"],
            tier1_checks: [
              { name: "desktop:guardrails", command: "cd packages/desktop && bash scripts/guardrails.sh" },
            ],
            tier2_checks: [
              { name: "desktop:guardrails", command: "cd packages/desktop && bash scripts/guardrails.sh" },
            ],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "nvsd/factory":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: [],
        domains: [
          {
            name: "factory",
            lkgr_ref: "refs/lkgr/factory",
            paths: ["**"],
            tier1_checks: [
              {
                name: "factory:typecheck",
                command: "([ -d node_modules ] || bun install --frozen-lockfile --ignore-scripts) && bun run typecheck",
              },
            ],
            tier2_checks: [
              {
                name: "factory:check",
                command: "([ -d node_modules ] || bun install --frozen-lockfile --ignore-scripts) && bun run check",
              },
            ],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "nvsd/kit":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: [],
        domains: [
          {
            name: "kit",
            lkgr_ref: "refs/lkgr/kit",
            paths: ["**"],
            tier1_checks: [
              { name: "kit:typecheck", command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun run typecheck" },
            ],
            tier2_checks: [
              { name: "kit:check", command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun run check" },
            ],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "nvsd/md":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: [],
        domains: [
          {
            name: "md",
            lkgr_ref: "refs/lkgr/md",
            paths: ["**"],
            tier1_checks: [
              { name: "md:notes-check", command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun run check" },
            ],
            tier2_checks: [
              { name: "md:notes-check", command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun run check" },
              {
                name: "md:index-fresh",
                command: "([ -d node_modules ] || bun install --frozen-lockfile) && bun run index && git diff --exit-code -- public",
              },
            ],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "nvsd/rebar":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: [],
        domains: [
          {
            name: "swift",
            lkgr_ref: "refs/lkgr/swift",
            paths: ["**"],
            tier1_checks: [{ name: "rebar:swift-build", command: "swift build" }],
            tier2_checks: [{ name: "rebar:swift-test", command: "swift test" }],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "nvsd/shhh":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: [],
        domains: [
          {
            name: "desktop",
            lkgr_ref: "refs/lkgr/desktop",
            paths: ["**"],
            tier1_checks: [{ name: "shhh:guardrails", command: "bash scripts/guardrails.sh" }],
            tier2_checks: [
              { name: "shhh:guardrails", command: "bash scripts/guardrails.sh" },
              { name: "shhh:cargo-check", command: "cargo check --workspace" },
            ],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "nvsd/uc-status":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: [],
        domains: [
          {
            name: "app",
            lkgr_ref: "refs/lkgr/app",
            paths: ["**"],
            tier1_checks: [{ name: "uc-status:build", command: "zsh build.sh" }],
            tier2_checks: [{ name: "uc-status:build", command: "zsh build.sh" }],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "nvsd/work":
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: [],
        domains: [
          {
            name: "work",
            lkgr_ref: "refs/lkgr/work",
            paths: ["**"],
            tier1_checks: [{ name: "work:typecheck", command: "([ -d node_modules ] || npm ci) && npm run typecheck" }],
            tier2_checks: [{ name: "work:check", command: "([ -d node_modules ] || npm ci) && npm run check" }],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };

    case "ManyAve/manyave":
    case "ManyAve/v1":
    case "ManyAve/Avenues": {
      // `--ignore-scripts` as in their CI: the `prepare` script changes the checkout's Git hooks.
      const install = "([ -d node_modules ] || bun install --frozen-lockfile --ignore-scripts) && ";
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: ["infra/cloud/migrations/**"],
        domains: [
          {
            name: "app",
            lkgr_ref: "refs/lkgr/app",
            paths: ["**"],
            tier1_checks: [{ name: "app:typecheck", command: `${install}bun run typecheck` }],
            tier2_checks: [{ name: "app:check", command: `${install}bun run check` }],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };
    }

    case "builtbyfriends/archive":
    case "nvsd/archive":
      return makeUnconfiguredConfig(repo, "archive repository (no root test or build suite)");

    case "nvsd/anti-sabotage-audit":
    case "nvsd/workflows":
    case "nvsd/worklog": {
      const check = { name: "content:check", command: 'bun "$HOME/Projects/vein/deploy/bwf/checks/content.ts"' };
      return {
        repo: repo.full_name,
        trunk: repo.default_branch,
        max_fix_attempts: 3,
        batch_window_seconds: 300,
        batch_max_commits: 6,
        irreversible_paths: [],
        domains: [
          {
            name: "content",
            lkgr_ref: "refs/lkgr/content",
            paths: ["**"],
            tier1_checks: [check],
            tier2_checks: [check],
          },
        ],
        shadow_mode: shadowMode(repo.full_name),
        unconfigured: false,
        unconfigured_reason: "",
      };
    }
  }

  // 3. Auto-detect real checks for any newly added repo — NEVER fall back to fake git/file checks!
  if (topFiles.has("workspace.blood") || topFiles.has("package.blood")) {
    return {
      repo: repo.full_name,
      trunk: repo.default_branch,
      max_fix_attempts: 3,
      batch_window_seconds: 300,
      batch_max_commits: 6,
      irreversible_paths: ["package.lock", "workspace.blood"],
      domains: [
        {
          name: "blood",
          lkgr_ref: "refs/lkgr/blood",
          paths: ["**"],
          tier1_checks: [{ name: "blood:check", command: "blood --json check" }],
          tier2_checks: [
            { name: "blood:check", command: "blood --json check" },
            { name: "blood:test", command: "blood --json test" },
          ],
        },
      ],
      shadow_mode: shadowMode(repo.full_name),
      unconfigured: false,
      unconfigured_reason: "",
    };
  }

  if (topFiles.has("package.json")) {
    const pkgRaw = readMirrorFile(barePath, repo.default_branch, "package.json");
    if (pkgRaw) {
      try {
        const pkg = JSON.parse(pkgRaw) as { scripts?: Record<string, string> };
        const scripts = pkg.scripts ?? {};
        const useBun = topFiles.has("bun.lock") || topFiles.has("bun.lockb");
        const installPrefix = useBun
          ? "([ -d node_modules ] || bun install --frozen-lockfile) && "
          : topFiles.has("package-lock.json")
            ? "([ -d node_modules ] || npm ci) && "
            : "";
        const runner = useBun ? "bun run" : "npm run";
        const t2: CheckSpec[] = [];
        if (scripts.check) {
          t2.push({ name: "pkg:check", command: `${installPrefix}${runner} check` });
        } else {
          if (scripts.typecheck) t2.push({ name: "pkg:typecheck", command: `${installPrefix}${runner} typecheck` });
          if (scripts.lint) t2.push({ name: "pkg:lint", command: `${installPrefix}${runner} lint` });
          if (scripts.test && !scripts.test.includes("no test specified") && !scripts.test.includes("do not run tests")) {
            t2.push({ name: "pkg:test", command: `${installPrefix}${runner} test` });
          }
          if (t2.length === 0 && scripts.build) {
            t2.push({ name: "pkg:build", command: `${installPrefix}${runner} build` });
          }
        }
        if (t2.length > 0) {
          return {
            repo: repo.full_name,
            trunk: repo.default_branch,
            max_fix_attempts: 3,
            batch_window_seconds: 300,
            batch_max_commits: 6,
            irreversible_paths: topFiles.has("drizzle.config.ts") ? ["drizzle/**", "migrations/**"] : [],
            domains: [
              {
                name: "default",
                lkgr_ref: "refs/lkgr/default",
                paths: ["**"],
                tier1_checks: [t2[0]!],
                tier2_checks: t2,
              },
            ],
            shadow_mode: shadowMode(repo.full_name),
            unconfigured: false,
            unconfigured_reason: "",
          };
        }
      } catch {
        // Invalid package.json -> leave unconfigured
      }
    }
  }

  if (topFiles.has("Cargo.toml")) {
    return {
      repo: repo.full_name,
      trunk: repo.default_branch,
      max_fix_attempts: 3,
      batch_window_seconds: 300,
      batch_max_commits: 6,
      irreversible_paths: [],
      domains: [
        {
          name: "rust",
          lkgr_ref: "refs/lkgr/rust",
          paths: ["**"],
          tier1_checks: [{ name: "cargo:check", command: "cargo check --workspace" }],
          tier2_checks: [{ name: "cargo:test", command: "cargo test --workspace" }],
        },
      ],
      shadow_mode: shadowMode(repo.full_name),
      unconfigured: false,
      unconfigured_reason: "",
    };
  }

  if (topFiles.has("Package.swift")) {
    return {
      repo: repo.full_name,
      trunk: repo.default_branch,
      max_fix_attempts: 3,
      batch_window_seconds: 300,
      batch_max_commits: 6,
      irreversible_paths: [],
      domains: [
        {
          name: "swift",
          lkgr_ref: "refs/lkgr/swift",
          paths: ["**"],
          tier1_checks: [{ name: "swift:build", command: "swift build" }],
          tier2_checks: [{ name: "swift:test", command: "swift test" }],
        },
      ],
      shadow_mode: shadowMode(repo.full_name),
      unconfigured: false,
      unconfigured_reason: "",
    };
  }

  return makeUnconfiguredConfig(repo, "no real test, typecheck, lint, or build scripts detected");
}

const sorted = [...byName.values()].sort((a, b) => {
  const aOrg = a.full_name.startsWith("builtbyfriends/") ? 0 : 1;
  const bOrg = b.full_name.startsWith("builtbyfriends/") ? 0 : 1;
  if (aOrg !== bOrg) return aOrg - bOrg;
  return a.full_name.localeCompare(b.full_name);
});

const registryEntries = [];
for (const repo of sorted) {
  const slug = repo.full_name.replace("/", "__");
  const barePath =
    repo.full_name === "builtbyfriends/buildwithfriends"
      ? join(RUNTIME_DIR, "bwf.git")
      : join(REPOS_DIR, `${slug}.git`);
  const configPath = join(CONFIGS_DIR, `${slug}.train.json`);
  const shadow = shadowMode(repo.full_name);

  const tok = mintToken(repo.full_name);
  let hasCommits = false;
  if (!existsSync(barePath)) {
    console.log(
      `[sync-repos] cloning bare mirror: ${repo.full_name} (${repo.private ? "private" : "public"}, ${repo.default_branch}, shadow=${shadow})`,
    );
    const cloneRes = runGitAuth(
      ["clone", "--bare", "--single-branch", "--branch", repo.default_branch, repo.clone_url, barePath],
      tok,
    );
    if (cloneRes.exitCode === 0) {
      hasCommits = true;
    } else {
      // Empty repos (e.g. builtbyfriends/tabula-rasa) fail single-branch clone because they have 0 commits
      if (existsSync(barePath)) rmSync(barePath, { recursive: true, force: true });
      hasCommits = false;
    }
  } else {
    Bun.spawnSync(["git", "--git-dir", barePath, "remote", "set-url", "origin", repo.clone_url]);
    // Refresh a watch-only mirror from GitHub so config detection sees latest HEAD. In a live repo Vein's
    // trunk can be ahead of GitHub, and this would drop what landed.
    if (shadow) {
      runGitAuth(
        ["fetch", "origin", `+refs/heads/${repo.default_branch}:refs/heads/${repo.default_branch}`],
        tok,
        barePath,
      );
    }
    hasCommits =
      Bun.spawnSync(["git", "--git-dir", barePath, "rev-parse", "--verify", `refs/heads/${repo.default_branch}`])
        .exitCode === 0;
  }

  if (!hasCommits) {
    const emptyCfg = makeUnconfiguredConfig(repo, "empty repository (no commits yet)");
    writeFileSync(configPath, JSON.stringify(emptyCfg, null, 2) + "\n");
    registryEntries.push({
      repo: repo.full_name,
      bare_repo: "",
      upstream_url: repo.clone_url,
      upstream_remote: "origin",
      config_path: configPath,
      is_private: repo.private,
      shadow_mode: shadow,
      unconfigured: true,
      unconfigured_reason: emptyCfg.unconfigured_reason,
      doomed_updates_url: "",
      doomed_publish_token: "",
      quarantine_agent: "",
    });
    continue;
  }

  enforceShadowSafety(barePath, shadow);

  const cfgObj = buildRepoTrainConfig(repo, barePath);
  writeFileSync(configPath, JSON.stringify(cfgObj, null, 2) + "\n");

  // NEVER pre-seed refs/lkgr/* before real checks pass!
  // In shadow mode, clear any stale unverified refs/lkgr/* on unconfigured repos.
  if (cfgObj.unconfigured) {
    for (const dom of cfgObj.domains) {
      Bun.spawnSync(["git", "--git-dir", barePath, "update-ref", "-d", dom.lkgr_ref]);
    }
  }

  registryEntries.push({
    repo: repo.full_name,
    bare_repo: barePath,
    upstream_url: repo.clone_url,
    upstream_remote: "origin",
    config_path: configPath,
    is_private: repo.private,
    shadow_mode: shadow,
    unconfigured: cfgObj.unconfigured,
    unconfigured_reason: cfgObj.unconfigured_reason,
    doomed_updates_url: !shadow && repo.full_name === "builtbyfriends/buildwithfriends" ? "http://127.0.0.1:4000" : "",
    doomed_publish_token: "",
    quarantine_agent:
      !shadow && repo.full_name === "builtbyfriends/buildwithfriends"
        ? join(VEIN_DIR, "deploy/bwf/quarantine-agent.sh")
        : "",
  });
}

writeFileSync(REGISTRY_PATH, JSON.stringify({ repos: registryEntries }, null, 2) + "\n");
console.log(`\nWrote ${registryEntries.length} repositories to ${REGISTRY_PATH}:`);
for (const e of registryEntries) {
  const statusTag = e.unconfigured ? `SKIPPED/UNCONFIGURED (${e.unconfigured_reason})` : "CONFIGURED";
  console.log(`  - ${e.repo} [${e.is_private ? "private" : "public"}] [${e.shadow_mode ? "watch only" : "live"}] ${statusTag}`);
}
