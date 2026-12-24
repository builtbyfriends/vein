import { afterEach, beforeEach, expect, test } from "bun:test";
import { AppTest } from "doomed/test";
import app from "../src/app";
import { sync } from "../src/sync";
import { startCloudflare } from "../test/cloudflare";
import { loadConfig } from "./config";
import { join, remove, tempFolder } from "./files";
import { startHub, type RunningHub } from "./server";

let dir: string;
let cloudflare: Awaited<ReturnType<typeof startCloudflare>>;
let running: RunningHub;
const HOME = "https://vein.example";

const start = async () => {
  running = await startHub({
    person: "Zack", url: HOME, port: 0, hostname: "127.0.0.1", data: join(dir, "hub"), pollMs: 3_600_000, repos: [],
    access: { team: cloudflare.team, audience: "app", toolsAudience: "tools", emails: ["zack@example.com"] },
  });
};
beforeEach(async () => {
  dir = await tempFolder("vein-access-");
  cloudflare = await startCloudflare();
  await start();
});
afterEach(async () => {
  await running.stop();
  await cloudflare.stop();
  await remove(dir);
});

const post = (path: string, token: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(running.url + path, { method: "POST", headers: { "Cf-Access-Jwt-Assertion": token, ...headers }, body: JSON.stringify(body) });

let pushes = 0;
/** What a window sends when someone presses something. */
function press(token: string, name: string, input: unknown, headers?: Record<string, string>) {
  const id = `window-${++pushes}`;
  return post("/sync/push", token, { protocolVersion: 1, schemaHash: sync.schemaHash, clientGroupId: id, clientId: id, mutations: [{ id: 1, name, input }] }, headers);
}
const opens = async (token: string, headers?: Record<string, string>) => (await press(token, "refresh", {}, headers)).status === 200;
const uses = (token: string, name: string, input: unknown = {}, headers?: Record<string, string>) =>
  post("/mcp", token, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: input } }, headers);
const said = async (response: Response) => JSON.parse(((await response.json()) as any).result.content[0].text);

test("someone who signed in with Cloudflare answers as the person, without a key", async () => {
  const { id } = await said(await uses(await cloudflare.sign({ aud: ["tools"] }), "ask_human", { question: "Which currency?" }));
  expect((await press(await cloudflare.sign(), "answer", { decisionId: id, choice: -1, note: "Euros" }, { Origin: HOME })).status).toBe(200);
  expect(running.hub.row("decisions", id)).toMatchObject({ status: "answered", answer: "Euros" });
  expect(running.hub.rows("events").find(({ text }) => text === "answered")!.actor).toBe("Zack");
});

test("only what Cloudflare signed for this app and this person counts", async () => {
  expect(await opens(await cloudflare.sign())).toBe(true);
  expect(await opens(await cloudflare.sign({ email: "Zack@Example.com" }))).toBe(true);
  const now = Math.floor(Date.now() / 1000);
  const wrong = {
    "another app": { aud: ["other"] },
    "another team": { iss: "https://other.cloudflareaccess.com" },
    "someone else": { email: "eve@example.com" },
    "a service token": { email: undefined, common_name: "token.access", sub: "" },
    "too old": { exp: now - 120 },
    "without an end": { exp: undefined },
    "not yet": { nbf: now + 600 },
  };
  for (const [why, claims] of Object.entries(wrong)) expect([why, await opens(await cloudflare.sign(claims))]).toEqual([why, false]);
  expect(await opens(await cloudflare.sign({}, { alg: "none" }))).toBe(false);
  expect(await opens(await cloudflare.impostor())).toBe(false);
  const [head, , signature] = (await cloudflare.sign({ email: "eve@example.com" })).split(".");
  const [, body] = (await cloudflare.sign()).split(".");
  expect(await opens(`${head}.${body}.${signature}`)).toBe(false);
  for (const junk of ["", "a.b.c", "zack@example.com"]) expect(await opens(junk)).toBe(false);
  expect((await fetch(`${running.url}/sync/push`, { method: "POST", headers: { "Cf-Access-Authenticated-User-Email": "zack@example.com" }, body: "{}" })).status).toBe(401);
});

test("another website can't use the sign-in of someone who visits it", async () => {
  const token = await cloudflare.sign();
  expect(await opens(token, { Origin: "https://evil.example" })).toBe(false);
  expect(await opens(token, { Origin: "null" })).toBe(false);
  expect((await uses(await cloudflare.sign({ aud: ["tools"] }), "whoami", {}, { Origin: "https://evil.example" })).status).toBe(401);
});

test("a tool that someone signs in is an agent, and can't open a window", async () => {
  const token = await cloudflare.sign({ aud: ["tools"] });
  expect((await said(await uses(token, "whoami"))).agent).toBe("signed-in-tools");
  expect(await opens(token)).toBe(false);
  expect((await uses(await cloudflare.sign(), "whoami")).status).toBe(401);
  // Only /mcp takes the sign-in. The rest is for keys.
  expect((await post("/api/whoami", token, {})).status).toBe(401);
  expect((await post("/r/shop/train/tick", token, {})).status).toBe(401);
});

test("signed-in tools stay out once a person revokes them, also after a restart", async () => {
  await press(await cloudflare.sign(), "revokeAgent", { name: "signed-in-tools" });
  const tool = async () => (await uses(await cloudflare.sign({ aud: ["tools"] }), "whoami")).status;
  expect(await tool()).toBe(401);
  await running.stop();
  await start();
  expect(await tool()).toBe(401);
  expect(running.hub.row("agents", "signed-in-tools")!.revoked).toBe(true);
});

test("a made-up key id doesn't make the hub ask Cloudflare each time", async () => {
  for (let tries = 0; tries < 5; tries++) expect(await opens(await cloudflare.sign({}, { kid: `made-up-${tries}` }))).toBe(false);
  expect(await opens(await cloudflare.sign())).toBe(true);
  expect(cloudflare.asked()).toBe(1);
});

test("signing out also signs out of Cloudflare", () => {
  const t = new AppTest(app, running.hub.server);
  t.click("Sign out");
  expect(t.openedUrls).toEqual([`${HOME}/cdn-cgi/access/logout`]);
});

test("hub.json can't let tools in as the person", async () => {
  const file = join(dir, "hub.json");
  const access = { team: "https://example.cloudflareaccess.com/", audience: "app", toolsAudience: "tools", emails: ["Zack@Example.com"] };
  const load = async (changes: object) => {
    await Bun.write(file, JSON.stringify({ url: HOME, access: { ...access, ...changes } }));
    return loadConfig(file);
  };
  expect((await load({})).access).toEqual({ ...access, team: "https://example.cloudflareaccess.com", emails: ["zack@example.com"] });
  await expect(load({ toolsAudience: "app" })).rejects.toThrow("must be a different Access application");
  await expect(load({ emails: [] })).rejects.toThrow('needs an "audience" and "emails"');
  await expect(load({ team: "http://example.com" })).rejects.toThrow('"team" in "access"');
});
