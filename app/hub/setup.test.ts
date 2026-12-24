import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ok } from "../demo/engine";
import { landHead } from "../demo/land";
import { edit } from "../demo/seed";
import { loadConfig } from "./config";
import { startHub } from "./server";
import { addRepo, guessChecks } from "./setup";
import { follow } from "./upstream";

let dir: string;
let github: string;
let file: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "vein-setup-"));
  github = join(dir, "github/shop.git");
  const work = join(dir, "work");
  await ok(dir, "git", "init", "-q", "-b", "trunk", work);
  await Bun.write(join(work, "package.json"), JSON.stringify({ scripts: { lint: "true", test: "true" } }));
  await Bun.write(join(work, "bun.lock"), "");
  await Bun.write(join(work, "db/migrations/1.sql"), "");
  await ok(work, "git", "add", "-A");
  await ok(work, "git", "commit", "-q", "-m", "Start");
  await ok(dir, "git", "clone", "-q", "--bare", work, github);
  file = join(dir, "hub.json");
  await Bun.write(file, JSON.stringify({ data: "data", port: 0, pollMs: 100, veinServer: { command: join(import.meta.dir, "../demo/vein-server.ts") } }));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const add = (more = {}) => addRepo(file, loadConfig(file), { from: github, ...more });
const shop = () => loadConfig(file).repos[0]!;
const sha = (repo: string) => ok(repo, "git", "rev-parse", "refs/heads/trunk");
const commitOnGithub = async (path: string) => {
  const work = await edit(join(dir, `person-${path}`), github, { [path]: "hello\n" });
  await ok(work, "git", "push", "-q", "origin", "HEAD:trunk");
};

test("checks come from the scripts that a repo has", () => {
  const scripts = JSON.stringify({ scripts: { lint: "x", typecheck: "x", test: 'echo "Error: no test specified"' } });
  const { tier1, tier2 } = guessChecks(["package.json", "pnpm-lock.yaml"], scripts);
  expect(tier1.map(({ command }) => command)).toEqual(["pnpm run lint", "pnpm run typecheck"]);
  expect(tier2.map(({ command }) => command)).toEqual(["pnpm install --frozen-lockfile && pnpm run lint", "pnpm run typecheck"]);
  expect(guessChecks(["workspace.blood"], "").tier2[0]!.command).toBe("blood test");
  expect(guessChecks(["notes.md"], "")).toEqual({ tier1: [], tier2: [] });
});

test("adding a repo copies it and works out its settings", async () => {
  await add();
  expect(await sha(shop().git)).toBe(await sha(github));
  const train = JSON.parse(await readFile(shop().train, "utf8"));
  expect(train).toMatchObject({ trunk: "trunk", irreversible_paths: ["db/migrations/**"] });
  expect(train.domains[0].tier2_checks[0].command).toBe("bun install --frozen-lockfile && bun run lint");
  expect(add()).rejects.toThrow("There already is a repo shop");
});

test("the hub runs a vein-server for the repo, starts it again, and sends landings on only if told to", async () => {
  await add({ publish: true });
  const running = await startHub(loadConfig(file));
  const until = async (done: () => boolean | Promise<boolean>) => {
    for (let tries = 0; tries < 150 && !(await done()); tries++) await Bun.sleep(50);
    expect(await done()).toBe(true);
  };
  try {
    const key = running.hub.keys.addAgent("ada");
    const at = `${running.url}/as/${key}/r/shop`;
    await until(() => running.hub.row("repos", "shop")!.engineOnline);
    const work = await edit(join(dir, "agent"), `${at}.git`, { "a.txt": "a\n" });
    expect((await landHead(work, at, { intent: "Add a", trunk: "trunk" })).admitted).toBe(true);
    expect(await follow(shop(), "trunk")).toBe("");
    expect(await sha(github)).toBe(await sha(shop().git));

    const pid = (await Bun.$`pgrep -f ${`${shop().git} --config`}`.text()).trim();
    process.kill(Number(pid));
    await until(() => !running.hub.row("repos", "shop")!.engineOnline);
    await until(() => running.hub.row("repos", "shop")!.engineOnline);
  } finally {
    await running.stop();
  }
  expect((await Bun.$`pgrep -f ${`${shop().git} --config`}`.nothrow().text()).trim()).toBe("");
}, 20_000);

test("new commits upstream come here, and neither side is ever overwritten", async () => {
  await add();
  await commitOnGithub("one");
  expect(await follow(shop(), "trunk")).toBe("");
  expect(await sha(shop().git)).toBe(await sha(github));

  const work = await edit(join(dir, "landed"), shop().git, { "b.txt": "b\n" });
  await ok(work, "git", "push", "-q", "origin", "HEAD:trunk");
  const before = await sha(github);
  expect(await follow(shop(), "trunk")).toContain("1 commit landed here");
  expect(await sha(github)).toBe(before);

  await commitOnGithub("two");
  const [here, there] = [await sha(shop().git), await sha(github)];
  expect(await follow({ ...shop(), publish: true }, "trunk")).toContain("by hand");
  expect([await sha(shop().git), await sha(github)]).toEqual([here, there]);
});
