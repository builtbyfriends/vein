// Reads the bare repositories, and serves them to `git clone` and `git fetch`.
import { join, remove, TEMP, tempFolder } from "./files";

const MAX_PATHS = 5000;
const MAX_FILE_BYTES = 200_000;
const MAX_DIFF_BYTES = 60_000;
/** For a change that a person has to read before it lands. */
const MAX_REVIEW_BYTES = 400_000;
const MAX_COMMITS = 50;

// Nothing from the environment or from someone's own Git settings changes what these commands print.
const env = { PATH: Bun.env.PATH ?? "", HOME: TEMP, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", LC_ALL: "C" };

export async function git(cwd: string, args: string[], as: Record<string, string | undefined> = env): Promise<string> {
  const run = Bun.spawn(["git", ...args], { cwd, env: as, stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, code] = await Promise.all([run.stdout.text(), run.stderr.text(), run.exited]);
  if (code !== 0) throw new Error(`git ${args[0]} failed: ${err.trim().slice(0, 500)}`);
  return out;
}

export const headOf = async (repo: string, trunk: string) => (await git(repo, ["rev-parse", "--verify", `refs/heads/${trunk}`])).trim();

/** `more` counts the files that aren't in the list: those over the limit, and those with a line break in their name. */
export async function pathsAt(repo: string, sha: string): Promise<{ paths: string; more: number }> {
  const all = (await git(repo, ["ls-tree", "-r", "-z", "--name-only", sha])).split("\0").filter(Boolean);
  const listed = all.filter((path) => !path.includes("\n")).slice(0, MAX_PATHS);
  return { paths: listed.join("\n"), more: all.length - listed.length };
}

/** Leaves out a character that the limit cuts in half. */
export const textOf = (bytes: Uint8Array, limit: number) => new TextDecoder().decode(bytes.subarray(0, limit), { stream: bytes.length > limit });

/** Runs to the end before it returns, because a sync mutator can't wait. */
export function fileAt(repo: string, sha: string, path: string): { content: string; note: string } {
  const run = Bun.spawnSync(["git", "cat-file", "blob", `${sha}:${path}`], { cwd: repo, env, stdout: "pipe", stderr: "pipe", maxBuffer: 20_000_000 });
  if (!run.success) return { content: "", note: "This file isn't in the latest version, or it is too large to show." };
  if (run.stdout.subarray(0, 8000).includes(0)) return { content: "", note: "This file isn't text." };
  const note = run.stdout.length > MAX_FILE_BYTES ? `Only the first ${MAX_FILE_BYTES / 1000} KB are here.` : "";
  return { content: textOf(run.stdout, MAX_FILE_BYTES), note };
}

/** The same as `git`, for a sync mutator, which can't wait. Empty when it fails. */
export function gitNow(repo: string, args: string[]): string {
  const run = Bun.spawnSync(["git", ...args], { cwd: repo, env, stdout: "pipe", stderr: "ignore", maxBuffer: 50_000_000 });
  return run.success ? run.stdout.toString() : "";
}

export interface Landing {
  bundleId: string;
  sha: string;
  at: number;
}

/** The commits that landed through Vein, oldest first. A bundle that was fixed has more than one. */
export async function landings(repo: string, trunk: string, limit = 500): Promise<Landing[]> {
  const log = await git(repo, ["log", `refs/heads/${trunk}`, "-n", String(limit), "--format=%H%x1f%ct%x1f%(trailers:key=Vein-Bundle,valueonly,separator=%x2C)%x1e"]);
  return log
    .split("\x1e")
    .map((entry) => entry.trim().split("\x1f"))
    .filter((parts) => parts[2])
    .map(([sha, at, ids]) => ({ sha: sha!, at: Number(at) * 1000, bundleId: ids!.split(",")[0]! }))
    .reverse();
}

export interface Patch {
  diff: string;
  added: number;
  removed: number;
  files: number;
}

/** Ends at a whole line, unless the first line alone is too long. */
export function clip(diff: string, most = MAX_DIFF_BYTES): string {
  if (diff.length <= most) return diff;
  const end = diff.lastIndexOf("\n", most);
  return `${diff.slice(0, end > 0 ? end : most)}\n… the rest is too long to show here`;
}

export async function patchOf(repo: string, sha: string): Promise<Patch> {
  if (!/^[0-9a-f]{7,64}$/.test(sha)) return { diff: "", added: 0, removed: 0, files: 0 };
  const show = (format: string) => git(repo, ["show", "--format=", "--no-color", "--no-ext-diff", format, sha]);
  const [diff, stat] = await Promise.all([show("--patch"), show("--numstat")]);
  return { diff: clip(diff), ...totals(stat) };
}

function totals(stat: string): Omit<Patch, "diff"> {
  const rows = stat.split("\n").filter(Boolean).map((row) => row.split("\t"));
  const sum = (column: number) => rows.reduce((total, row) => total + (Number(row[column]) || 0), 0);
  return { added: sum(0), removed: sum(1), files: rows.length };
}

/** The conversation that a change came from. */
export async function transcriptOf(repo: string, bundleId: string): Promise<string> {
  if (!/^[\w.-]+$/.test(bundleId)) return "";
  return git(repo, ["cat-file", "blob", `refs/context/${bundleId}`]).then((text) => text.slice(0, 40_000), () => "");
}

/** The bundles that Vein keeps a conversation for. One that came in through GitHub has no trailer, so only this finds it. */
export async function contextsOf(repo: string): Promise<string[]> {
  return (await git(repo, ["for-each-ref", "--format=%(refname)", "refs/context"])).split("\n").filter(Boolean).map((ref) => ref.slice("refs/context/".length));
}

/** When a commit was made. Now, if it isn't here. */
export async function timeOf(repo: string, sha: string): Promise<number> {
  if (!/^[0-9a-f]{7,64}$/.test(sha)) return Date.now();
  return git(repo, ["show", "-s", "--format=%ct", sha]).then((seconds) => Number(seconds) * 1000 || Date.now(), () => Date.now());
}

export interface Candidate {
  paths: string[];
  /** The same for the same edit, also after a rebase. */
  fingerprint: string;
  /** For people to read, and cut when it is long. */
  patch: Patch;
  commits: { sha: string; title: string; at: number; diff: string }[];
}

async function patchBetween(dir: string, args: string[]): Promise<Patch> {
  // With more lines around each edit, so that people can unfold them.
  const [diff, stat] = await Promise.all([git(dir, ["diff", "--no-color", "-U20", ...args]), git(dir, ["diff", "--numstat", ...args])]);
  return { diff, ...totals(stat) };
}

async function commitsIn(dir: string, base: string): Promise<Candidate["commits"]> {
  const log = await git(dir, ["log", "--reverse", "--no-merges", "--format=%H%x09%ct%x09%s", `${base}..candidate`]);
  const rows = log.split("\n").filter(Boolean).slice(-MAX_COMMITS);
  let left = MAX_REVIEW_BYTES;
  const commits: Candidate["commits"] = [];
  for (const row of rows) {
    const [sha, seconds, ...title] = row.split("\t") as [string, string, ...string[]];
    const diff = clip(await git(dir, ["show", "--format=", "--no-color", "--no-renames", "--no-ext-diff", "--no-textconv", sha]), Math.max(0, left));
    left -= diff.length;
    commits.push({ sha, title: title.join("\t"), at: Number(seconds) * 1000, diff });
  }
  return commits;
}

/** What a submitted Git bundle would change on trunk. This never writes to the repository. */
export async function inspectBundle(repo: string, trunk: string, bundleBase64: string): Promise<Candidate> {
  const dir = await tempFolder("vein-hub-");
  try {
    const head = await headOf(repo, trunk);
    await git(dir, ["init", "-q", "--bare", "."]);
    await Bun.write(join(dir, "objects/info/alternates"), `${join(repo, "objects")}\n`);
    // Git only accepts a bundle whose starting point can be reached from here.
    await git(dir, ["update-ref", "refs/heads/trunk", head]);
    await Bun.write(join(dir, "change.bundle"), Uint8Array.fromBase64(bundleBase64));
    await git(dir, ["fetch", "-q", "--no-tags", "change.bundle", "HEAD:refs/heads/candidate"]);
    const base = (await git(dir, ["merge-base", "trunk", "candidate"])).trim();
    // Without rename detection, so that moving a file away also counts as touching it.
    const range = ["--no-renames", "--no-ext-diff", "--no-textconv", `${base}..candidate`];
    const paths = (await git(dir, ["diff", "--name-only", "-z", ...range])).split("\0").filter(Boolean);
    const patch = await git(dir, ["diff", "--no-color", "--binary", "-U0", ...range]);
    // Line numbers and object names change when others land first. Every line that the change adds or removes counts,
    // and so does the mode of each file.
    const edit = patch.replace(/^@@ .*$/gm, "@@").replace(/^index [0-9a-f]+\.\.[0-9a-f]+/gm, "index");
    const changed = await patchBetween(dir, range);
    return { paths, patch: { ...changed, diff: clip(changed.diff, MAX_REVIEW_BYTES) }, commits: await commitsIn(dir, base), fingerprint: new Bun.CryptoHasher("sha256").update(edit).digest("hex").slice(0, 32) };
  } finally {
    await remove(dir);
  }
}

/** Answers `git clone` and `git fetch`. There is no `git push`, because changes land through Vein. */
export async function serveGit(request: Request, repo: string, path: string): Promise<Response> {
  const url = new URL(request.url);
  const service = path === "info/refs" ? url.searchParams.get("service") : path;
  if (service === "git-receive-pack") {
    return new Response("Vein has no pushes. Commit on trunk and run `vein land`.\n", { status: 403 });
  }
  if (service !== "git-upload-pack") return new Response("Not found\n", { status: 404 });
  const protocol = request.headers.get("git-protocol") ?? "";
  const gitEnv = { ...env, ...(/^[\w=:.-]+$/.test(protocol) && { GIT_PROTOCOL: protocol }) };
  const headers = { "Cache-Control": "no-store" };

  if (path === "info/refs" && request.method === "GET") {
    const run = Bun.spawn(["git", "upload-pack", "--stateless-rpc", "--advertise-refs", repo], { env: gitEnv, stdout: "pipe", stderr: "ignore" });
    const refs = await run.stdout.bytes();
    if ((await run.exited) !== 0) return new Response("This repository can't be read\n", { status: 500 });
    const intro = "001e# service=git-upload-pack\n0000";
    return new Response(new Blob([intro, refs]), {
      headers: { ...headers, "Content-Type": "application/x-git-upload-pack-advertisement" },
    });
  }
  if (path === "git-upload-pack" && request.method === "POST") {
    const raw = await request.arrayBuffer();
    const body = request.headers.get("content-encoding") === "gzip" ? Bun.gunzipSync(raw) : new Uint8Array(raw);
    const run = Bun.spawn(["git", "upload-pack", "--stateless-rpc", repo], { env: gitEnv, stdin: body, stdout: "pipe", stderr: "ignore" });
    return new Response(run.stdout, { headers: { ...headers, "Content-Type": "application/x-git-upload-pack-result" } });
  }
  return new Response("Not found\n", { status: 404 });
}
