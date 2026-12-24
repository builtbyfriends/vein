// `bun run hub repo add`: copies a repo here, writes its train.json, and adds it to hub.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HubConfig } from "./config";
import { git } from "./git";

interface Check {
  name: string;
  command: string;
}

const INSTALLS: [file: string, install: string, run: string][] = [
  ["bun.lock", "bun install --frozen-lockfile", "bun run"],
  ["bun.lockb", "bun install --frozen-lockfile", "bun run"],
  ["pnpm-lock.yaml", "pnpm install --frozen-lockfile", "pnpm run"],
  ["yarn.lock", "yarn install --frozen-lockfile", "yarn run"],
  ["package-lock.json", "npm ci", "npm run"],
];
/** Fast enough for an agent to run before each landing, and all that the hub runs afterwards. */
const FAST = ["lint", "typecheck", "type-check"];
const FULL = [...FAST, "test", "build"];
const CANNOT_UNDO = /(^|\/)(migrations|drizzle)\//;

/** What to check in a repo that has no train.json. Vein's own computer starts from a clean clone, so there it installs first. */
export function guessChecks(paths: readonly string[], packageJson: string): { tier1: Check[]; tier2: Check[] } {
  const has = (path: string) => paths.includes(path);
  if (has("workspace.blood")) return { tier1: [{ name: "check", command: "blood check" }], tier2: [{ name: "test", command: "blood test" }] };
  if (has("Cargo.toml")) return { tier1: [{ name: "check", command: "cargo check" }], tier2: [{ name: "test", command: "cargo test" }] };
  if (!has("package.json")) return { tier1: [], tier2: [] };
  const scripts: Record<string, string> = JSON.parse(packageJson).scripts ?? {};
  const [, install, run] = INSTALLS.find(([file]) => has(file)) ?? ["", "bun install", "bun run"];
  const real = (name: string) => scripts[name] && !scripts[name]!.includes("no test specified");
  const checks = (names: string[]) => names.filter(real).map((name) => ({ name, command: `${run} ${name}` }));
  const all = checks(real("check") ? ["check"] : FULL);
  if (all[0]) all[0] = { ...all[0], command: `${install} && ${all[0].command}` };
  return { tier1: checks(real("check") ? ["check"] : FAST), tier2: all };
}

export interface NewRepo {
  /** OWNER/NAME on GitHub, or anything else that `git clone` takes. */
  from: string;
  name?: string;
  description?: string;
  publish?: boolean;
}

/** Returns what it set up, in sentences. */
export async function addRepo(file: string, config: HubConfig, { from, name: given, description = "", publish = false }: NewRepo): Promise<string[]> {
  const upstream = /^[\w.-]+\/[\w.-]+$/.test(from) ? `git@github.com:${from}.git` : from;
  const name = (given ?? upstream.replace(/\/+$/, "").split(/[/:]/).at(-1)!.replace(/\.git$/, "")).toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(name)) throw new Error(`"${name}" can't be a repo's name. Give another one with --name`);
  if (config.repos.some((repo) => repo.name === name)) throw new Error(`There already is a repo ${name}. Give another name with --name`);

  const bare = join(config.data, "repos", `${name}.git`);
  if (existsSync(bare)) throw new Error(`${bare} is already there, so this didn't touch it`);
  mkdirSync(join(config.data, "repos"), { recursive: true });
  await git(config.data, ["clone", "-q", "--bare", "--", upstream, bare], { ...process.env, GIT_TERMINAL_PROMPT: "0" });
  const trunk = (await git(bare, ["symbolic-ref", "--short", "HEAD"])).trim();
  const paths = (await git(bare, ["ls-tree", "-r", "-z", "--name-only", "HEAD"])).split("\0").filter(Boolean);
  const read = (path: string) => (paths.includes(path) ? git(bare, ["cat-file", "blob", `HEAD:${path}`]) : Promise.resolve(""));

  const said = [`${name}: copied ${paths.length} files of ${trunk} to ${bare}`];
  const own = await read("train.json");
  let train;
  if (own) {
    train = JSON.parse(own);
    said.push("It has its own train.json, so this uses a copy of that.");
  } else {
    const { tier1, tier2 } = guessChecks(paths, await read("package.json"));
    const cannotUndo = new Set(paths.filter((path) => CANNOT_UNDO.test(path)).map((path) => `${path.slice(0, path.search(CANNOT_UNDO))}${path.slice(path.search(CANNOT_UNDO)).match(/^\/?[^/]+\//)![0]}**`));
    train = {
      repo: from,
      trunk,
      max_fix_attempts: 3,
      batch_window_seconds: 300,
      batch_max_commits: 5,
      irreversible_paths: [...cannotUndo].sort(),
      // vein-server gives everything that no pattern names to the first domain.
      domains: [{ name: "all", lkgr_ref: "refs/lkgr/all", paths: [], tier1_checks: tier1, tier2_checks: tier2 }],
    };
    const named = (checks: Check[]) => checks.map(({ command }) => command).join("; ") || "nothing";
    said.push(`Before landing, agents run: ${named(tier1)}`, `After landing, Vein runs: ${named(tier2)}`);
    if (tier2.length === 0) said.push("Without checks, Vein lets everything through. Add some to its train.json.");
    if (cannotUndo.size > 0) said.push(`These ask you before they land: ${train.irreversible_paths.join(", ")}`);
  }
  mkdirSync(join(config.data, "trains"), { recursive: true });
  const trainFile = join(config.data, "trains", `${name}.json`);
  writeFileSync(trainFile, `${JSON.stringify(train, null, 2)}\n`);
  said.push(`Its settings are in ${trainFile}`);
  for (const { lkgr_ref } of train.domains) if (lkgr_ref) await git(bare, ["update-ref", lkgr_ref, "HEAD"]);

  const raw = JSON.parse(readFileSync(file, "utf8"));
  raw.repos = [...(raw.repos ?? []), { name, description, git: bare, train: trainFile, upstream, publish }];
  writeFileSync(file, `${JSON.stringify(raw, null, 2)}\n`);
  return said;
}
