import { afterEach, beforeEach, expect, test } from "bun:test";
import { ok, sh } from "../demo/engine";
import { landHead } from "../demo/land";
import { edit, seed } from "../demo/seed";
import { join, remove, tempFolder } from "./files";
import { namesIn, pastOf } from "./history";
import { startHub, type RunningHub } from "./server";

const DAY = 24 * 60;
let dir: string;
let work: string;
let shop: Awaited<ReturnType<typeof seed>>;
let running: RunningHub | undefined;

beforeEach(async () => {
  dir = await tempFolder("vein-history-");
  shop = await seed(dir);
  work = join(dir, "work");
  await ok(dir, "git", "clone", "-q", shop.git, work);
});
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await shop.engine.stop();
  await remove(dir);
});

const git = (...command: string[]) => ok(work, "git", ...command);
async function dated(minutes: number, ...command: string[]) {
  const date = new Date(Date.now() - minutes * 60_000).toISOString();
  const { code, out } = await sh(work, ["git", ...command], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_AUTHOR_NAME: "mia" });
  if (code !== 0) throw new Error(out);
}
async function commit(path: string, title: string, minutes: number) {
  await Bun.write(join(work, path), `${title}\n`);
  await git("add", "-A");
  await dated(minutes, "commit", "-q", "-m", title);
}
/** A branch from trunk with two commits, that isn't pushed. */
async function branch(name: string, minutes: number) {
  await git("checkout", "-q", "-b", name, "main");
  await commit(`${name}.md`, `Begin ${name}`, minutes);
  await commit(`${name}.md`, `End ${name}`, minutes - 5);
}
const start = async () => {
  running = await startHub({
    person: "Zack", url: "http://hub.example", port: 0, hostname: "127.0.0.1", data: join(dir, "hub"), pollMs: 3_600_000,
    repos: [{ name: "shop", git: shop.git, engine: shop.engine.url, train: shop.trainFile }],
  });
  await running.mirror.readAll();
  return running;
};
const titles = () => running!.hub.rows("changes").map(({ title, state }) => `${state}: ${title}`).sort();

test("the message of a merge names its branch and what it was for", () => {
  expect(namesIn("Merge pull request #7 from acme/fix/cart", "Fix the cart\n\nIt was empty.")).toEqual({ branch: "fix/cart", title: "Fix the cart", body: "It was empty." });
  expect(namesIn("Merge branch 'cart' into main", "")).toEqual({ branch: "cart", title: "Merge branch 'cart' into main", body: "" });
  expect(namesIn("Fix the cart", "It was empty.")).toEqual({ branch: "", title: "Fix the cart", body: "It was empty." });
});

test("a merged branch has its own commits, and those of trunk stay out of it", async () => {
  await branch("cart", 60);
  await git("checkout", "-q", "main");
  await commit("trunk.md", "Meanwhile", 57);
  await dated(50, "merge", "-q", "--no-ff", "-m", "Merge pull request #7 from acme/cart\n\nFix the cart", "cart");
  await git("push", "-q", "origin", "main");
  const past = await pastOf(shop.git, "main");
  const merge = past.find(({ title }) => title === "Fix the cart")!;
  expect(merge).toMatchObject({ branch: "cart", by: "mia", isOpen: false, files: 1 });
  expect(merge.steps.map(({ title }) => title)).toEqual(["Begin cart", "End cart"]);
  expect(past.find(({ title }) => title === "Meanwhile")!.steps).toEqual([]);
});

test("only branches that people still work on are open", async () => {
  await branch("fresh", 30);
  await branch("stale", 30 * DAY);
  await branch("squashed", 40);
  await git("checkout", "-q", "-b", "single", "main");
  await commit("single.md", "One step", 20);
  await git("checkout", "-q", "main");
  await dated(10, "cherry-pick", "single");
  await git("push", "-q", "origin", "main", "fresh", "stale", "single");
  const open = (await pastOf(shop.git, "main")).filter(({ isOpen }) => isOpen);
  expect(open.map(({ branch, title }) => [branch, title])).toEqual([["fresh", "Begin fresh"]]);
});

test("the hub shows a branch, reads its code when someone opens it, and follows it to trunk", async () => {
  await branch("cart", 60);
  await git("push", "-q", "origin", "cart");
  const { hub, mirror } = await start();
  expect(titles()).toEqual(["branch: Begin cart", "merged: Start shop"]);
  const open = hub.rows("changes").find(({ state }) => state === "branch")!;
  expect(open).toMatchObject({ branch: "cart", unread: true, diff: "" });

  hub.codeIsRead(open.id);
  expect(hub.row("changes", open.id)).toMatchObject({ unread: false });
  expect(hub.row("changes", open.id)!.diff).toContain("+End cart");
  expect(hub.rows("commits").filter(({ changeId }) => changeId === open.id).map(({ diff }) => diff.includes("Begin cart"))).toEqual([true, true]);

  hub.write((tx) => tx.notes.put({ id: "note", changeId: open.id, by: "Zack", at: 1, path: "", line: 0, findingId: "", text: "Nice" }));
  await git("checkout", "-q", "main");
  await dated(1, "merge", "-q", "--no-ff", "-m", "Merge branch 'cart'\n\nFix the cart", "cart");
  await git("push", "-q", "origin", "main", ":cart");
  await mirror.readAll();
  expect(titles()).toEqual(["merged: Fix the cart", "merged: Start shop"]);
  expect(hub.row("notes", "note")!.changeId).toBe(hub.rows("changes").find(({ title }) => title === "Fix the cart")!.id);
});

test("a branch that someone deletes goes away", async () => {
  await branch("cart", 60);
  await git("push", "-q", "origin", "cart");
  const { hub, mirror } = await start();
  await git("push", "-q", "origin", ":cart");
  await mirror.readAll();
  expect(titles()).toEqual(["merged: Start shop"]);
  expect(hub.rows("commits")).toEqual([]);
});

test("what landed through Vein is there once", async () => {
  const landed = await edit(join(dir, "landed"), shop.git, { "web/cart.html": "<h1>Cart</h1>\n" });
  await landHead(landed, shop.engine.url, { intent: "Rename the cart", domain: "web" });
  await start();
  expect(titles()).toEqual(["admitted: Rename the cart", "merged: Start shop"]);
});
