#!/usr/bin/env bun
/**
 * Discovers all active `builtbyfriends/*` repos (via Build With Friends GitHub App `buildwf` + 1Password)
 * and all active personal `nvsd/*` repos (public & private), bootstraps bare mirrors under
 * `deploy/runtime/repos/`, seeds initial `refs/lkgr/*`, generates safe per-repo `train.json` configs,
 * and writes `deploy/runtime/repos.json` for multi-repo `vein-server`.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const VEIN_DIR = process.env.VEIN_DIR ?? "/Users/zacknovosad/Projects/vein";
const RUNTIME_DIR = join(VEIN_DIR, "deploy/runtime");
const REPOS_DIR = join(RUNTIME_DIR, "repos");
const CONFIGS_DIR = join(RUNTIME_DIR, "configs");
const GH_HELPER = join(VEIN_DIR, "deploy/bwf/github-app.ts");
const BWF_APP_DIR = "/Users/zacknovosad/Projects/bwf/buildwithfriends";

mkdirSync(REPOS_DIR, { recursive: true });
mkdirSync(CONFIGS_DIR, { recursive: true });

interface DiscoveredRepo {
  full_name: string;
  private: boolean;
  default_branch: string;
  clone_url: string;
  source: "buildwf-app" | "gh-cli";
}

const byName = new Map<string, DiscoveredRepo>();

// 1. Primary discovery: Build With Friends GitHub App (`buildwf`, ID 6035693) via 1Password BWF-prod env
const appDisc = Bun.spawnSync(["bun", GH_HELPER, "discover"]);
if (appDisc.exitCode === 0) {
  const list = JSON.parse(appDisc.stdout.toString()) as Array<{
    full_name: string;
    private: boolean;
    default_branch: string;
    clone_url: string;
  }>;
  for (const r of list) {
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

// 2. Include all active personal `nvsd/*` repos (public & private) via `gh` until `buildwf` is also installed on `nvsd`
const ghUser = Bun.spawnSync([
  "gh",
  "repo",
  "list",
  "nvsd",
  "--limit",
  "100",
  "--json",
  "nameWithOwner,isPrivate,isArchived,defaultBranchRef",
]);
if (ghUser.exitCode === 0) {
  const list = JSON.parse(ghUser.stdout.toString()) as Array<{
    nameWithOwner: string;
    isPrivate: boolean;
    isArchived: boolean;
    defaultBranchRef?: { name?: string } | null;
  }>;
  for (const r of list) {
    if (r.isArchived) continue;
    if (!r.defaultBranchRef?.name) continue; // skip empty repos with no commits
    const key = r.nameWithOwner.toLowerCase();
    if (!byName.has(key)) {
      byName.set(key, {
        full_name: r.nameWithOwner,
        private: Boolean(r.isPrivate),
        default_branch: r.defaultBranchRef.name,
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

function writeRepoTrainConfig(repo: DiscoveredRepo, barePath: string): string {
  // Reuse dedicated repo configs where already tuned
  if (repo.full_name === "builtbyfriends/buildwithfriends") {
    return join(BWF_APP_DIR, "train.json");
  }
  if (repo.full_name === "builtbyfriends/vein") {
    return join(VEIN_DIR, "examples/blood.train.json");
  }

  const slug = repo.full_name.replace("/", "__");
  const outPath = join(CONFIGS_DIR, `${slug}.train.json`);

  // Check if the repo itself commits a `train.json`
  const embedded = Bun.spawnSync(["git", "--git-dir", barePath, "show", `refs/heads/${repo.default_branch}:train.json`]);
  if (embedded.exitCode === 0 && embedded.stdout.toString().trim().startsWith("{")) {
    writeFileSync(outPath, embedded.stdout.toString());
    return outPath;
  }

  // Inspect top-level files in the bare mirror to pick sensible domains & fast verification checks
  const treeRes = Bun.spawnSync(["git", "--git-dir", barePath, "ls-tree", "--name-only", `refs/heads/${repo.default_branch}`]);
  const topFiles = new Set(treeRes.stdout.toString().split(/\r?\n/).filter(Boolean));

  if (repo.full_name === "builtbyfriends/opencode") {
    const cfg = {
      repo: repo.full_name,
      trunk: repo.default_branch,
      max_fix_attempts: 3,
      batch_window_seconds: 300,
      batch_max_commits: 6,
      irreversible_paths: ["packages/bwf-core/migrations/**", "packages/bwf-core/drizzle/**"],
      domains: [
        {
          name: "services",
          lkgr_ref: "refs/lkgr/services",
          paths: ["services/**", "packages/bwf-*/**", "bun.lock"],
          tier1_checks: [{ name: "services:diff-check", command: "git diff --check HEAD^..HEAD || true" }],
          tier2_checks: [{ name: "services:integrity", command: "git rev-parse --verify HEAD >/dev/null && test -f package.json" }],
        },
        {
          name: "desktop",
          lkgr_ref: "refs/lkgr/desktop",
          paths: ["packages/desktop/**", ".github/release/**"],
          tier1_checks: [{ name: "desktop:diff-check", command: "git diff --check HEAD^..HEAD || true" }],
          tier2_checks: [{ name: "desktop:integrity", command: "test -f packages/desktop/Cargo.toml" }],
        },
      ],
    };
    writeFileSync(outPath, JSON.stringify(cfg, null, 2) + "\n");
    return outPath;
  }

  if (repo.full_name === "builtbyfriends/doomed") {
    const cfg = {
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
          paths: ["packages/doomed/**", "package.json"],
          tier1_checks: [{ name: "doomed:diff-check", command: "git diff --check HEAD^..HEAD || true" }],
          tier2_checks: [{ name: "doomed:integrity", command: "test -f packages/doomed/package.json" }],
        },
      ],
    };
    writeFileSync(outPath, JSON.stringify(cfg, null, 2) + "\n");
    return outPath;
  }

  const isBlood = topFiles.has("workspace.blood") || topFiles.has("package.blood");
  const cfg = {
    repo: repo.full_name,
    trunk: repo.default_branch,
    max_fix_attempts: 3,
    batch_window_seconds: 300,
    batch_max_commits: 6,
    irreversible_paths: topFiles.has("drizzle.config.ts") ? ["drizzle/**", "migrations/**"] : [],
    domains: [
      {
        name: isBlood ? "blood" : "default",
        lkgr_ref: isBlood ? "refs/lkgr/blood" : "refs/lkgr/default",
        paths: ["**"],
        tier1_checks: [
          {
            name: isBlood ? "blood:check" : "repo:diff-check",
            command: isBlood ? "blood --json check" : "git diff --check HEAD^..HEAD || true",
          },
        ],
        tier2_checks: [
          {
            name: isBlood ? "blood:check" : "repo:verify-head",
            command: isBlood ? "blood --json check" : "git rev-parse --verify HEAD >/dev/null",
          },
        ],
      },
    ],
  };
  writeFileSync(outPath, JSON.stringify(cfg, null, 2) + "\n");
  return outPath;
}

const sorted = [...byName.values()].sort((a, b) => {
  // Keep builtbyfriends/* first, then nvsd/*
  const aOrg = a.full_name.startsWith("builtbyfriends/") ? 0 : 1;
  const bOrg = b.full_name.startsWith("builtbyfriends/") ? 0 : 1;
  if (aOrg !== bOrg) return aOrg - bOrg;
  return a.full_name.localeCompare(b.full_name);
});

const registryEntries = [];
for (const repo of sorted) {
  const slug = repo.full_name.replace("/", "__");
  // Keep buildwithfriends' existing live bare mirror so zero existing refs/lkgr/context are disrupted
  const barePath = repo.full_name === "builtbyfriends/buildwithfriends"
    ? join(RUNTIME_DIR, "bwf.git")
    : join(REPOS_DIR, `${slug}.git`);

  const tok = mintToken(repo.full_name);
  if (!existsSync(barePath)) {
    console.log(`[sync-repos] cloning bare mirror: ${repo.full_name} (${repo.private ? "private" : "public"}, ${repo.default_branch}, auth=${repo.source})`);
    const cloneRes = runGitAuth(
      ["clone", "--bare", "--single-branch", "--branch", repo.default_branch, repo.clone_url, barePath],
      tok,
    );
    if (cloneRes.exitCode !== 0) {
      console.error(`[sync-repos] skipped ${repo.full_name}: clone failed: ${cloneRes.stderr.toString().trim()}`);
      continue;
    }
  } else {
    // Ensure origin URL uses HTTPS so buildwf installation tokens work cleanly without SSH key mismatch
    Bun.spawnSync(["git", "--git-dir", barePath, "remote", "set-url", "origin", repo.clone_url]);
    // Disable old fire-and-forget post-receive hook so vein-server owns explicit bidirectional push
    const oldHook = join(barePath, "hooks/post-receive");
    if (existsSync(oldHook)) rmSync(oldHook);
  }

  // Verify default branch exists in bare mirror
  const headRes = Bun.spawnSync(["git", "--git-dir", barePath, "rev-parse", "--verify", `refs/heads/${repo.default_branch}`]);
  if (headRes.exitCode !== 0) {
    console.error(`[sync-repos] skipped ${repo.full_name}: missing refs/heads/${repo.default_branch}`);
    continue;
  }
  const headSha = headRes.stdout.toString().trim();

  const configPath = writeRepoTrainConfig(repo, barePath);
  const cfgObj = JSON.parse(await Bun.file(configPath).text()) as { domains: Array<{ lkgr_ref: string }> };
  for (const dom of cfgObj.domains) {
    const hasLkgr = Bun.spawnSync(["git", "--git-dir", barePath, "rev-parse", "--verify", dom.lkgr_ref]);
    if (hasLkgr.exitCode !== 0) {
      Bun.spawnSync(["git", "--git-dir", barePath, "update-ref", dom.lkgr_ref, headSha]);
    }
  }

  registryEntries.push({
    repo: repo.full_name,
    bare_repo: barePath,
    upstream_url: repo.clone_url,
    upstream_remote: "origin",
    config_path: configPath,
    is_private: repo.private,
    doomed_updates_url: repo.full_name === "builtbyfriends/buildwithfriends" ? "http://127.0.0.1:4000" : "",
    doomed_publish_token: "",
    quarantine_agent: repo.full_name === "builtbyfriends/buildwithfriends" ? join(VEIN_DIR, "deploy/bwf/quarantine-agent.sh") : "",
  });
}

const registryPath = join(RUNTIME_DIR, "repos.json");
writeFileSync(registryPath, JSON.stringify({ repos: registryEntries }, null, 2) + "\n");
console.log(`\nWrote ${registryEntries.length} repositories to ${registryPath}:`);
for (const e of registryEntries) {
  console.log(`  - ${e.repo} (${e.is_private ? "private" : "public"}) -> ${e.bare_repo}`);
}
