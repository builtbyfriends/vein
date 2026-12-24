// The change that waits for a review in the demo. It is the one that added this app to Vein, so all of it is real.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { ok, sh } from "./engine";

interface Review {
  title: string;
  body: string;
  base: Record<string, string>;
  commits: { title: string; at: string; patch: string }[];
  chapters: { title: string; text: string; files: string[] }[];
  findings: { path: string; start: number; end: number; priority: string; title: string; body: string; resolved: boolean; at: string }[];
}

export async function readReview(): Promise<Review> {
  return JSON.parse(Buffer.from(Bun.gunzipSync(await Bun.file(join(import.meta.dir, "review.json.gz")).bytes())).toString());
}

/** A clone with the commits of the change on it, as far apart as they were. */
export async function applyReview(dir: string, clone: string, { commits }: Review): Promise<string> {
  await mkdir(dir, { recursive: true });
  await ok(dir, "git", "clone", "-q", clone, ".");
  const last = Date.parse(commits.at(-1)!.at);
  for (const { title, at, patch } of commits) {
    await Bun.write(join(dir, ".git/next.patch"), patch);
    await ok(dir, "git", "apply", "--index", ".git/next.patch");
    const date = new Date(Date.now() - (last - Date.parse(at))).toISOString();
    const { code, out } = await sh(dir, ["git", "commit", "-q", "-m", title], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
    if (code !== 0) throw new Error(out);
  }
  return dir;
}
