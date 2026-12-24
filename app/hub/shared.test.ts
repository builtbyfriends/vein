import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { landHead } from "../demo/land";
import { edit, seed } from "../demo/seed";
import { SharedEngine, SharedServer } from "./shared";
import { startHub, type RunningHub } from "./server";

const TOKEN = "shared-token";
let dir: string;
let shop: Awaited<ReturnType<typeof seed>>;
let running: RunningHub;
let asked: string[];
let server: ReturnType<typeof Bun.serve>;
let id: string;

const stranger = { id: "other", repo: "acme/other", domain: "default", state: "Quarantined", commit_sha: "", context: { intent: "Not for you" } };

const start = async () => {
  running = await startHub({
    person: "Zack", url: "http://hub.example", port: 0, hostname: "127.0.0.1", data: join(dir, "hub"), pollMs: 3_600_000,
    sharedServer: { url: `http://127.0.0.1:${server.port}`, tokenEnv: "TEST_VEIN_TOKEN", every: 60 },
    repos: [{ name: "shop", shared: "acme/shop", git: shop.git, engine: `http://127.0.0.1:${server.port}`, train: shop.trainFile }],
  });
};

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "vein-shared-"));
  shop = await seed(dir);
  const work = await edit(join(dir, "work"), shop.git, { "web/cart.html": "<p>Cart</p>\n" });
  id = (await landHead(work, shop.engine.url, { intent: "Rename the cart" })).bundle_id;
  asked = [];
  const from = async (path: string) => (await fetch(shop.engine.url + path)).json() as Promise<any>;
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const { pathname } = new URL(request.url);
      asked.push(`${request.method} ${pathname}`);
      if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) return new Response("", { status: 401 });
      if (pathname === "/repos") {
        return Response.json([
          { repo: "acme/other", domains: [{ domain: "other", lkgr_sha: "", pending_count: 9, quarantined_count: 9, fix_forward_count: 0, needs_hil_count: 0 }] },
          { repo: "acme/shop", last_sync_error: "fatal: https://x-access-token:secret@github.com/acme/shop refused", ...(await from("/train/status")) },
        ]);
      }
      if (pathname === "/quarantine") return Response.json([stranger]);
      if (pathname === "/bundles/other") return Response.json({ bundle: stranger, receipts: [] });
      if (pathname === `/bundles/${id}`) {
        const detail = await from(pathname);
        return Response.json({ ...detail, bundle: { ...detail.bundle, repo: "acme/shop" } });
      }
      return new Response("", { status: 404 });
    },
  });
  process.env.TEST_VEIN_TOKEN = TOKEN;
  await start();
});
afterEach(async () => {
  delete process.env.TEST_VEIN_TOKEN;
  await running.stop();
  await server.stop(true);
  await shop.engine.stop();
  await rm(dir, { recursive: true, force: true });
});

test("a shared server's repo shows its own changes, and nothing of the others", () => {
  expect(running.hub.rows("changes").map((change) => change.title)).toEqual(["Rename the cart"]);
  expect(running.hub.rows("domains").map(({ name }) => name)).not.toContain("other");
  const repo = running.hub.row("repos", "shop")!;
  expect(repo).toMatchObject({ engineOnline: true, readOnly: true });
  expect(repo.upstream).toContain("refused");
  expect(repo.upstream).not.toContain("secret");
});

test("reading again soon doesn't ask it again", async () => {
  const before = asked.length;
  await running.mirror.readAll();
  expect(asked.length).toBe(before);
});

test("nobody can change it through the hub", async () => {
  const key = running.hub.keys.personKey;
  const send = (path: string, method = "POST") => fetch(`${running.url}/r/shop${path}`, { method, headers: { Authorization: `Bearer ${key}` }, body: method === "POST" ? "{}" : undefined });
  for (const path of ["/bundles/land", "/train/tick", "/receipts", "/incidents/doomed", `/quarantine/${id}/transition`]) expect((await send(path)).status).toBe(403);
  await expect(running.hub.engines.get("shop")!.transition(id, "Abandon", "")).rejects.toThrow("only reads");
  await expect(running.hub.engines.get("shop")!.forward("POST", "/train/tick")).rejects.toThrow("only reads");
  expect((await send("/bundles/other", "GET")).status).toBe(404);
  expect(await (await send("/quarantine", "GET")).json()).toEqual([]);
  expect(asked.filter((one) => !one.startsWith("GET "))).toEqual([]);
});

test("a bundle id that isn't a valid address is not found", async () => {
  const response = await fetch(`${running.url}/r/shop/bundles/%`, { headers: { Authorization: `Bearer ${running.hub.keys.personKey}` } });
  expect(response.status).toBe(404);
});

test("a repo that the server doesn't have is not found, and a server in trouble is an error", async () => {
  const url = `http://127.0.0.1:${server.port}`;
  expect((await new SharedEngine(new SharedServer(url, TOKEN, 60_000), "acme/gone").forward("GET", "/train/status")).status).toBe(404);
  await expect(new SharedEngine(new SharedServer(url, "wrong", 60_000), "acme/shop").forward("GET", "/train/status")).rejects.toThrow("401");
});

test("after a failure it asks again in seconds", async () => {
  let up = false;
  let count = 0;
  const flaky = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => (count++, up ? Response.json([]) : new Response("", { status: 503 })) });
  try {
    const shared = new SharedServer(`http://127.0.0.1:${flaky.port}`, TOKEN, 600_000);
    await expect(shared.get("/repos")).rejects.toThrow("503");
    up = true;
    await expect(shared.get("/repos")).rejects.toThrow("503");
    expect(count).toBe(1);
    setSystemTime(Date.now() + 6_000);
    expect(await shared.get<unknown[]>("/repos")).toEqual([]);
  } finally {
    setSystemTime();
    await flaky.stop(true);
  }
});

test("the code shows without a token", async () => {
  await running.stop();
  await rm(join(dir, "hub"), { recursive: true, force: true });
  delete process.env.TEST_VEIN_TOKEN;
  asked = [];
  await start();
  expect(running.hub.row("repos", "shop")).toMatchObject({ engineOnline: false, readOnly: true, problem: "" });
  expect(running.hub.row("trees", "shop")!.paths).toContain("web/cart.html");
  expect(asked).toEqual([]);
});
