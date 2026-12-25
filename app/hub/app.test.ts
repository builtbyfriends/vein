// The app, the hub and Git together: what a person clicks ends up at the hub, and what agents do ends up on the screen.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { AppTest } from "doomed/test";
import { ok } from "../demo/engine";
import { landHead } from "../demo/land";
import { edit, seed } from "../demo/seed";
import app from "../src/app";
import { openChange, write } from "../test/person";
import { startHub, type RunningHub } from "./server";
import { join, remove, tempFolder } from "./files";

let dir: string;
let shop: Awaited<ReturnType<typeof seed>>;
let running: RunningHub;
let ada: string;
let t: AppTest;

beforeEach(async () => {
  dir = await tempFolder("vein-app-");
  shop = await seed(dir);
  running = await startHub({
    person: "Zack", url: "http://hub.example", port: 0, hostname: "127.0.0.1", data: join(dir, "hub"), pollMs: 3_600_000,
    repos: [{ name: "shop", git: shop.git, engine: shop.engine.url, train: shop.trainFile }],
  });
  ada = running.hub.keys.addAgent("ada");
  t = new AppTest(app, running.hub.server);
});
afterEach(async () => {
  await running.stop();
  await shop.engine.stop();
  await remove(dir);
});

/** Waits until something that the hub does on its own shows in the app. */
async function shows(look: () => void): Promise<void> {
  for (let tries = 0; ; tries++) {
    t.pull();
    try {
      return look();
    } catch (error) {
      if (tries === 200) throw error;
      await Bun.sleep(20);
    }
  }
}
const at = () => `${running.url}/as/${ada}/r/shop`;
async function call(name: string, input: unknown): Promise<any> {
  const response = await fetch(`${running.url}/api/${name}`, { method: "POST", headers: { Authorization: `Bearer ${ada}` }, body: JSON.stringify(input) });
  expect(response.status).toBe(200);
  return response.json();
}

test("a task that a person opens gets to an agent, and the agent's work gets back to the person", async () => {
  t.click("Tasks");
  t.click("New task");
  write(t, "Title", "Add a discount");
  t.key("Enter");
  t.flushSync();
  const [task] = running.hub.rows("tasks");
  expect(task).toMatchObject({ title: "Add a discount", status: "open", repo: "shop" });

  await call("claim_task", { task: task!.id });
  await shows(() => t.sees("Add a discount", "In progress"));
});

test("letting a change land in the inbox puts its commits on trunk", async () => {
  const work = await edit(join(dir, "work"), `${at()}.git`, { "infra/migrations/002.sql": "DROP TABLE orders;\n" });
  expect((await landHead(work, at(), { intent: "Drop orders", domain: "infra" })).admitted).toBe(false);
  t.click("Inbox");
  await shows(() => t.sees("1 decision for you"));
  t.sees("DROP TABLE orders;");

  t.click("Let it land");
  t.flushSync();
  expect((await landHead(work, at(), { intent: "Drop orders", domain: "infra" })).admitted).toBe(true);
  await shop.engine.tick();
  await running.mirror.readAll();
  await shows(() => t.sees("Nothing needs you"));
  t.click("Timeline");
  await shows(() => t.sees("Merged: Drop orders", "Home"));
  expect(await ok(dir, "git", "--git-dir", shop.git, "show", "main:infra/migrations/002.sql")).toBe("DROP TABLE orders;");
});

test("refusing in the inbox keeps the commits out", async () => {
  const work = await edit(join(dir, "work"), `${at()}.git`, { "infra/migrations/002.sql": "DROP TABLE orders;\n" });
  await landHead(work, at(), { intent: "Drop orders", domain: "infra" });
  t.click("Inbox");
  await shows(() => t.sees("1 decision for you"));
  t.click("Don't land it");
  t.flushSync();
  expect((await landHead(work, at(), { intent: "Drop orders", domain: "infra" })).admitted).toBe(false);
  expect(shop.engine.bundles.size).toBe(0);
});

test("a file opens with what is in Git", async () => {
  await running.mirror.readAll();
  t.pull();
  t.click("Code");
  write(t, "Find a file", "cart");
  t.click("api/cart.ts");
  t.flushSync();
  const inGit = await ok(dir, "git", "--git-dir", shop.git, "show", "main:api/cart.ts");
  t.sees(inGit.trim().split("\n")[0]!, "File contents");
});
