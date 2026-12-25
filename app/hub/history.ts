// What Git knows without a vein-server: what got to trunk on its own or through a branch, and the branches that are still open.
import { clip, git, gitNow } from "./git";

const MOST_LANDED = 60;
/** Enough to find the commits of the branches in those. */
const MOST_COMMITS = 1500;
const MOST_OPEN = 12;
const MOST_IN_BRANCH = 50;
/** A branch that nobody touched for this long is not being worked on. */
const STALE_MS = 14 * 24 * 3_600_000;
const MAX_REVIEW_BYTES = 400_000;
/** A tree without files, which Git always knows. */
const EMPTY = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

export interface Step {
  sha: string;
  title: string;
  at: number;
}
export interface Past {
  sha: string;
  title: string;
  body: string;
  by: string;
  at: number;
  /** Empty for a commit that was made on trunk. */
  branch: string;
  /** The commits of the branch, oldest first. */
  steps: Step[];
  added: number;
  removed: number;
  files: number;
  /** From the message of a commit that landed through Vein. */
  bundleId: string;
  isOpen: boolean;
}

interface Commit extends Step {
  parents: string[];
  by: string;
}

const FORMAT = "%x1e%H%x1f%P%x1f%at%x1f%an%x1f%s";
const recordsOf = (log: string) => log.split("\x1e").slice(1).map((record) => record.split("\x1f"));

function commitsOf(log: string): Map<string, Commit> {
  return new Map(recordsOf(log).map(([sha, parents, at, by, title]) => [sha!, { sha: sha!, parents: parents!.split(" ").filter(Boolean), at: Number(at) * 1000, by: by!, title: title!.trim() }]));
}

/** What a merge brought in, from its message. The first line only names the branch, and a title can be under it. */
export function namesIn(title: string, body: string): { branch: string; title: string; body: string } {
  const pull = title.match(/^Merge pull request #\d+ from [^/\s]+\/(\S+)$/);
  const branch = pull?.[1] ?? title.match(/^Merge (?:remote-tracking )?branch '(?:origin\/)?([^']+)'/)?.[1] ?? "";
  if (!branch) return { branch, title, body };
  const [first = "", ...rest] = body.split("\n");
  return { branch, title: first.trim() || (pull ? branch : title), body: rest.join("\n").trim() };
}

function totals(stat: string) {
  const rows = stat.split("\n").filter(Boolean).map((row) => row.split("\t"));
  const sum = (column: number) => rows.reduce((total, row) => total + (Number(row[column]) || 0), 0);
  return { added: sum(0), removed: sum(1), files: rows.length };
}

/** Changes when a branch moves, comes or goes. */
export const refsOf = (repo: string) => git(repo, ["for-each-ref", "--format=%(objectname) %(refname)", "refs/heads", "refs/upstream", "refs/remotes"]);

async function landedOn(repo: string, trunk: string): Promise<Past[]> {
  const [log, main] = await Promise.all([
    git(repo, ["log", `refs/heads/${trunk}`, "-n", String(MOST_COMMITS), `--format=${FORMAT}`]),
    git(repo, ["log", `refs/heads/${trunk}`, "--first-parent", "--diff-merges=first-parent", "--numstat", "-n", String(MOST_LANDED), `--format=${FORMAT}%x1f%b%x1f%(trailers:key=Vein-Bundle,valueonly,separator=%x2C)%x1f`]),
  ]);
  const commits = commitsOf(log);
  const landed = recordsOf(main).reverse();
  const seen = new Set<string>();
  /** Everything that a commit adds to what was seen before it. */
  const reach = (from: string | undefined): Commit[] => {
    const found: Commit[] = [];
    const todo = from ? [from] : [];
    while (todo.length > 0) {
      const sha = todo.pop()!;
      const commit = commits.get(sha);
      if (!commit || seen.has(sha)) continue;
      seen.add(sha);
      found.push(commit);
      todo.push(...commit.parents);
    }
    return found;
  };
  // What is older than the first of these came to trunk before it.
  reach(landed[0]?.[1]?.split(" ")[0]);
  return landed.map(([sha, parents, at, by, subject, message, bundle, stat]) => {
    const [before, ...merged] = parents!.split(" ").filter(Boolean);
    reach(before);
    // Merges inside of a branch, such as of trunk, aren't work.
    const steps = merged.flatMap(reach).filter((commit) => commit.parents.length < 2).sort((one, other) => one.at - other.at);
    seen.add(sha!);
    const names = merged.length > 0 ? namesIn(subject!.trim(), message!.trim()) : { branch: "", title: subject!.trim(), body: message!.trim() };
    return {
      ...names, sha: sha!, at: Number(at) * 1000, by: steps.at(-1)?.by ?? by!, bundleId: bundle!.trim().split(",")[0]!, isOpen: false, ...totals(stat!),
      steps: steps.slice(-MOST_IN_BRANCH).map(({ sha, title, at }) => ({ sha, title, at })),
    };
  });
}

async function openIn(repo: string, trunk: string): Promise<Past[]> {
  const list = await git(repo, ["for-each-ref", "--sort=-committerdate", `--no-merged=refs/heads/${trunk}`, "--format=%(objectname)%09%(committerdate:unix)%09%(refname)", "refs/heads", "refs/upstream", "refs/remotes"]);
  const branches = new Map<string, string>();
  for (const row of list.split("\n").filter(Boolean)) {
    const [sha, seconds, ref] = row.split("\t") as [string, string, string];
    const name = ref.replace(/^refs\/(heads|upstream|remotes\/[^/]+)\//, "");
    if (name === trunk || name === "HEAD" || branches.has(name) || Date.now() - Number(seconds) * 1000 > STALE_MS) continue;
    if (branches.size < MOST_OPEN) branches.set(name, sha);
  }
  const found = await Promise.all(
    [...branches].map(async ([branch, sha]) => {
      const range = `refs/heads/${trunk}...${sha}`;
      const [log, stat] = await Promise.all([
        // Leaves out what is on trunk as a copy, because GitHub can squash a branch into a new commit.
        git(repo, ["log", range, "--cherry-pick", "--right-only", "--no-merges", "-n", String(MOST_IN_BRANCH), `--format=${FORMAT}`]),
        git(repo, ["diff", "--numstat", range]).catch(() => ""),
      ]);
      const steps = [...commitsOf(log).values()].sort((one, other) => one.at - other.at);
      const last = steps.at(-1);
      return last && { sha, title: steps[0]!.title, body: "", by: last.by, at: last.at, branch, steps: steps.map(({ sha, title, at }) => ({ sha, title, at })), bundleId: "", isOpen: true, ...totals(stat) };
    }),
  );
  return found.filter((one) => !!one);
}

export const pastOf = async (repo: string, trunk: string): Promise<Past[]> => (await Promise.all([landedOn(repo, trunk), openIn(repo, trunk)])).flat();

/** The code of a change that is only in Git, and of each of its commits. Runs to the end before it returns, because a sync mutator can't wait. */
export function codeOf(repo: string, trunk: string, sha: string, isOpen: boolean, steps: readonly string[]): { diff: string; steps: string[] } {
  const patch = ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "-U20"];
  const before = isOpen ? gitNow(repo, ["merge-base", `refs/heads/${trunk}`, sha]) : gitNow(repo, ["rev-parse", "-q", "--verify", `${sha}^1`]);
  const diff = clip(gitNow(repo, [...patch, before.trim() || EMPTY, sha]), MAX_REVIEW_BYTES);
  let left = MAX_REVIEW_BYTES;
  return {
    diff,
    steps: steps.map((step) => {
      const one = clip(gitNow(repo, ["show", "--format=", ...patch.slice(1), step]), Math.max(0, left));
      left -= one.length;
      return one;
    }),
  };
}
