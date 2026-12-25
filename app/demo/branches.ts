// Work in the demo that got to trunk without Vein, or didn't get there yet: plain Git branches, as people push them.
import { ok, sh } from "./engine";
import { join, makeFolder } from "../hub/files";

interface Branch {
  name: string;
  by: string;
  /** How many minutes ago each commit was made, and its title. */
  commits: readonly (readonly [minutes: number, title: string])[];
  /** How many minutes ago it was merged, and as what. */
  merged?: readonly [minutes: number, title: string];
}

const SHOP: readonly Branch[] = [
  { name: "faster-photos", by: "cleo", commits: [[290, "Make photos load faster"], [262, "Keep the small ones in memory"], [214, "Load what is on screen first"]], merged: [188, "Make photos load faster"] },
  { name: "remember-cart", by: "dev", commits: [[205, "Remember the cart after signing out"], [171, "Forget it after thirty days"]], merged: [139, "Remember the cart after signing out"] },
  { name: "gift-cards", by: "dev", commits: [[158, "Sell gift cards"], [96, "Print the code on the receipt"], [41, "Let people pay with two cards"], [12, "Say how much is left on a card"]] },
  { name: "phone-menu", by: "cleo", commits: [[66, "Fit the menu on phones"], [24, "Close it with a swipe"]] },
];

export async function pushBranches(dir: string, git: string): Promise<void> {
  await makeFolder(dir);
  await ok(dir, "git", "clone", "-q", git, ".");
  const run = async (by: string, minutes: number, ...command: string[]) => {
    const date = new Date(Date.now() - minutes * 60_000).toISOString();
    const { code, out } = await sh(dir, ["git", ...command], { GIT_AUTHOR_NAME: by, GIT_COMMITTER_NAME: by, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
    if (code !== 0) throw new Error(out);
  };
  const start = await ok(dir, "git", "rev-parse", "HEAD");
  for (const { name, by, commits, merged } of SHOP) {
    await ok(dir, "git", "checkout", "-q", "-b", name, start);
    for (const [index, [minutes, title]] of commits.entries()) {
      await Bun.write(join(dir, `web/${name}.ts`), commits.slice(0, index + 1).map(([, step]) => `// ${step}\n`).join(""));
      await ok(dir, "git", "add", "-A");
      await run(by, minutes, "commit", "-q", "-m", title);
    }
    if (!merged) await ok(dir, "git", "push", "-q", "origin", name);
    await ok(dir, "git", "checkout", "-q", "main");
    if (merged) await run(by, merged[0], "merge", "-q", "--no-ff", "-m", `Merge branch '${name}'\n\n${merged[1]}`, name);
  }
  await ok(dir, "git", "push", "-q", "origin", "main");
}
