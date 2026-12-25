// Keeps a repo in step with where it came from, such as GitHub. Trunk only ever moves forward, on both sides.
import type { RepoConfig } from "./config";
import { git, headOf } from "./git";

/** With the owner's own Git settings and SSH keys, and without a question that nobody would see. */
const remoteEnv = () => ({ ...Bun.env, GIT_TERMINAL_PROMPT: "0", GIT_SSH_COMMAND: Bun.env.GIT_SSH_COMMAND ?? "ssh -o BatchMode=yes" });

/** Returns what someone should know, or nothing when both sides are the same. */
export async function follow(repo: RepoConfig, trunk: string): Promise<string> {
  const ref = `refs/upstream/${trunk}`;
  // All branches, because the timeline shows who works on what.
  await git(repo.git, ["fetch", "-q", "--no-tags", "--prune", repo.upstream!, "+refs/heads/*:refs/upstream/*"], remoteEnv());
  const [here, there] = await Promise.all([headOf(repo.git, trunk), git(repo.git, ["rev-parse", ref]).then((sha) => sha.trim())]);
  if (here === there) return "";
  const base = (await git(repo.git, ["merge-base", here, there]).catch(() => "")).trim();
  if (base === here) {
    // Only if nothing landed meanwhile. The next round tries again.
    await git(repo.git, ["update-ref", `refs/heads/${trunk}`, there, here]);
    return "";
  }
  const ahead = Number(await git(repo.git, ["rev-list", "--count", `${there}..${here}`]));
  const commits = `${ahead} commit${ahead === 1 ? "" : "s"}`;
  if (base !== there) return `Vein has ${commits} that upstream lacks, and upstream has others. Bring them together by hand: Vein never overwrites either side.`;
  if (!repo.publish) return `${commits} landed here and aren't upstream. Set "publish" for this repo in hub.json to send them.`;
  await git(repo.git, ["push", "-q", repo.upstream!, `${here}:refs/heads/${trunk}`], remoteEnv());
  return "";
}
