// hub.json: which repos the hub serves, and where each one's vein-server and Git repository are.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export interface RepoConfig {
  /** Part of its address, such as "vein" in /code/vein. */
  name: string;
  description?: string;
  /** The bare Git repository that its vein-server lands on. */
  git: string;
  /** The address of its vein-server. Agents must only be able to reach that through the hub. Without one, the hub runs it. */
  engine: string;
  /** Its name on `sharedServer`, such as "nvsd/md". The hub only reads a repo like this. */
  shared?: string;
  /** The same train.json that its vein-server uses. */
  train: string;
  /** Where the repo came from, for Git. New commits there come here too. */
  upstream?: string;
  /** Sends what lands here to `upstream`. Off unless this is true. */
  publish?: boolean;
  /** Ask a person before a change to one of `irreversible_paths` lands. On unless this is false. */
  askBeforeIrreversible?: boolean;
}

export interface HubConfig {
  /** What agents see as the name of whoever answers them. */
  person: string;
  /** The address that people and agents use. */
  url: string;
  port: number;
  hostname: string;
  /** Where the hub keeps its databases and the person's sign-in key. */
  data: string;
  /** How often to read each repo. */
  pollMs: number;
  repos: RepoConfig[];
  /** A vein-server that has many repos, and that something else runs. */
  sharedServer?: {
    url: string;
    /** The name of the environment variable with its token. The token itself never goes in hub.json. */
    tokenEnv: string;
    /** Seconds that an answer counts for. It can check each request with GitHub, which has a limit. */
    every: number;
  };
  /** How to run a vein-server for each repo that has no `engine`. */
  veinServer?: {
    /** The program that `blood build vein_server.main` makes. */
    command: string;
    /** The SSH keys that may sign checks, as `ssh-keygen` reads them. */
    allowedSigners: string;
    /** Seconds between rounds of the central checks. */
    every: number;
    /** A program that tries to fix what the central checks fail. */
    quarantineAgent?: string;
  };
}

export interface Train {
  trunk: string;
  irreversiblePaths: string[];
}

export function loadConfig(file: string): HubConfig {
  if (!existsSync(file)) throw new Error(`There is no ${file}. Copy hub.example.json to start one`);
  const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<HubConfig>;
  const from = (path: string) => resolve(dirname(resolve(file)), path);
  const port = raw.port ?? 4300;
  const repos = raw.repos ?? [];
  for (const repo of repos) {
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(repo.name ?? "") || repo.name.endsWith(".git")) {
      throw new Error(`"${repo.name}" can't be a repo's name. Use lowercase letters, numbers, dots, and dashes`);
    }
    for (const key of ["git", "train"] as const) if (!repo[key]) throw new Error(`Set "${key}" for the repo ${repo.name}`);
    if (!repo.shared) continue;
    if (!raw.sharedServer?.url) throw new Error(`Set "sharedServer" with a "url", because ${repo.name} is on it`);
    if (repo.engine || repo.upstream || repo.publish) throw new Error(`${repo.name} is on the shared server, so it can't have "engine", "upstream", or "publish"`);
  }
  const server = raw.veinServer;
  const alone = repos.find((repo) => !repo.engine && !repo.shared);
  if (alone && !server?.command) throw new Error(`Set "veinServer" with a "command", so that the hub can run one for ${alone.name}`);
  if (new Set(repos.map((repo) => repo.name)).size !== repos.length) throw new Error("Two repos have the same name");
  const shared = raw.sharedServer && { url: raw.sharedServer.url.replace(/\/+$/, ""), tokenEnv: raw.sharedServer.tokenEnv ?? "VEIN_API_TOKEN", every: raw.sharedServer.every ?? 60 };
  const data = from(raw.data ?? ".vein-hub");
  return {
    person: raw.person ?? "Owner",
    url: (raw.url ?? `http://127.0.0.1:${port}`).replace(/\/+$/, ""),
    port,
    hostname: raw.hostname ?? "127.0.0.1",
    data,
    pollMs: raw.pollMs ?? 4000,
    repos: repos.map((repo) => ({ ...repo, git: from(repo.git), train: from(repo.train), engine: repo.shared ? shared!.url : (repo.engine ?? "").replace(/\/+$/, "") })),
    sharedServer: shared,
    veinServer: server && {
      command: from(server.command),
      allowedSigners: server.allowedSigners ? from(server.allowedSigners) : join(data, "allowed_signers"),
      every: server.every ?? 60,
      quarantineAgent: server.quarantineAgent && from(server.quarantineAgent),
    },
  };
}

export function loadTrain(repo: RepoConfig): Train {
  const raw = JSON.parse(readFileSync(repo.train, "utf8"));
  if (typeof raw.trunk !== "string" || !Array.isArray(raw.irreversible_paths)) throw new Error(`${repo.train} needs "trunk" and "irreversible_paths"`);
  return { trunk: raw.trunk, irreversiblePaths: raw.irreversible_paths };
}
