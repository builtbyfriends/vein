import { afterEach, beforeEach, expect, test } from "bun:test";
import { ok, sh } from "../demo/engine";
import { landHead } from "../demo/land";
import { edit, seed } from "../demo/seed";
import { sync } from "../src/sync";
import { matches } from "./gate";
import { clip, pathsAt, textOf } from "./git";
import { startHub, type RunningHub } from "./server";
import { join, remove, tempFolder } from "./files";

let dir: string;
let shop: Awaited<ReturnType<typeof seed>>;
let running: RunningHub;
let person: string;
let ada: string;
let bob: string;

const start = async (git = shop.git) => {
  running = await startHub({
    person: "Zack", url: "http://hub.example", port: 0, hostname: "127.0.0.1", data: join(dir, "hub"), pollMs: 3_600_000,
    repos: [{ name: "shop", git, engine: shop.engine.url, train: shop.trainFile }],
  });
};

beforeEach(async () => {
  dir = await tempFolder("vein-hub-");
  shop = await seed(dir);
  await start();
  person = running.hub.keys.personKey;
  ada = running.hub.keys.addAgent("ada");
  bob = running.hub.keys.addAgent("bob");
});
afterEach(async () => {
  await running.stop();
  await shop.engine.stop();
  await remove(dir);
});

const post = (path: string, key: string | undefined, body: unknown) =>
  fetch(running.url + path, { method: "POST", headers: key ? { Authorization: `Bearer ${key}` } : {}, body: JSON.stringify(body) });

async function call(key: string | undefined, name: string, input: unknown = {}) {
  const response = await post(`/api/${name}`, key, input);
  return { status: response.status, body: (await response.json()) as any };
}

let pushes = 0;
/** What a window sends when a person presses something. */
async function press(key: string, name: string, input: unknown) {
  const id = `window-${++pushes}`;
  const response = await post("/sync/push", key, { protocolVersion: 1, schemaHash: sync.schemaHash, clientGroupId: id, clientId: id, mutations: [{ id: 1, name, input }] });
  return { status: response.status, body: (await response.json()) as any };
}

const decisions = () => running.hub.rows("decisions");
const change = (id: string) => running.hub.row("changes", id)!;
const at = (key: string) => `${running.url}/as/${key}/r/shop`;
const clone = (key: string) => `${running.url}/as/${key}/r/shop.git`;
const settled = async (done: () => boolean) => {
  for (let tries = 0; tries < 200 && !done(); tries++) await Bun.sleep(20);
  expect(done()).toBe(true);
};
const land = async (key: string, files: Record<string, string>, intent: string, more: { domain?: string; thread?: string; transcript?: string } = {}) =>
  landHead(await edit(join(dir, `work-${++pushes}`), clone(key), files), at(key), { intent, ...more });

test("the patterns match what vein-server matches", () => {
  expect(matches("infra/a/b.sql", "infra/**")).toBe(true);
  expect(matches("infrastructure/a", "infra/**")).toBe(false);
  expect(matches("a.txt", "a.txt")).toBe(true);
});

test("a long file never ends in half a character", () => {
  expect(textOf(new TextEncoder().encode("aé"), 2)).toBe("a");
  expect(textOf(new TextEncoder().encode("aé"), 3)).toBe("aé");
});

test("a long diff is cut, also when it is all one line", () => {
  expect(clip("x".repeat(200_000)).length).toBeLessThan(61_000);
  expect(clip(`${"x".repeat(50_000)}\n${"y".repeat(50_000)}`)).toBe(`${"x".repeat(50_000)}\n… the rest is too long to show here`);
});

test("a file with a line break in its name counts as left out of the list", async () => {
  const work = await edit(join(dir, "odd"), shop.git, { "odd\nname.txt": "Hello\n" });
  const { paths, more } = await pathsAt(work, "HEAD");
  expect(paths).not.toContain("odd");
  expect(more).toBe(1);
});

test("the person's key is private, and an agent's key is only kept as a hash", async () => {
  expect((await Bun.file(join(dir, "hub/person.key")).stat()).mode & 0o777).toBe(0o600);
  const stored = await Bun.file(join(dir, "hub/hub.sqlite-wal")).text().catch(() => Bun.file(join(dir, "hub/hub.sqlite")).text());
  expect(stored.includes(ada)).toBe(false);
});

test("the API only answers agents", async () => {
  expect((await call(undefined, "whoami")).status).toBe(401);
  expect((await call("wrong", "whoami")).status).toBe(401);
  expect((await call(person, "whoami")).status).toBe(401);
  expect((await call(ada, "whoami")).body.agent).toBe("ada");
  expect((await call(ada, "constructor")).status).toBe(404);
  expect((await call(ada, "claim_task", {})).body.error).toBe('claim_task needs "task"');
  expect((await call(ada, "whoami", { name: "bob" })).status).toBe(400);
});

test("one agent has a task at a time, and the next one can read what happened", async () => {
  const { body: task } = await call(ada, "create_task", { repo: "shop", title: "Add a discount" });
  expect((await call(ada, "list_tasks", { status: "" })).body.map((one: any) => one.id)).toContain(task.id);
  expect((await call(ada, "claim_task", { task: task.id })).body.status).toBe("working");
  expect((await call(bob, "claim_task", { task: task.id })).body.error).toBe("ada has this task");
  expect((await call(bob, "finish_task", { task: task.id, summary: "Done" })).status).toBe(409);
  expect(running.hub.row("agents", "ada")!.doing).toBe(task.id);
  await call(ada, "release_task", { task: task.id, why: "Needs the price list" });
  await call(bob, "claim_task", { task: task.id });
  const { body } = await call(bob, "get_task", { task: task.id });
  expect(body.agent).toBe("bob");
  expect(body.history.map((one: any) => one.body)).toContain("Needs the price list");
});

test("an agent waits for a person's answer, and can't answer for them", async () => {
  const { body: question } = await call(ada, "ask_human", {
    question: "Which currency?", options: [{ label: "Dollars", consequence: "US only" }, { label: "Euros", consequence: "EU only" }], recommended: 1,
  });
  expect((await press(ada, "answer", { decisionId: question.id, choice: 0, note: "" })).status).toBe(401);
  expect((await call(bob, "wait_for_answer", { question: question.id, seconds: 0 })).status).toBe(403);
  expect((await call(ada, "wait_for_answer", { question: question.id, seconds: 0 })).body.status).toBe("open");

  const waiting = call(ada, "wait_for_answer", { question: question.id, seconds: 50 });
  await Bun.sleep(30);
  await press(person, "answer", { decisionId: question.id, choice: 1, note: "Dollars later" });
  expect((await waiting).body).toMatchObject({ status: "answered", answer: "Euros", note: "Dollars later" });

  const { body: bare } = await call(ada, "ask_human", { question: "Which size?", options: [{ label: "Small", consequence: null }] });
  expect(running.hub.row("decisions", bare.id)!.options[0]!.consequence).toBe("");

  const again = await press(person, "answer", { decisionId: question.id, choice: 0, note: "" });
  expect(again.body.results[0].status).toBe("rejected");
  expect(running.hub.row("decisions", question.id)!.choice).toBe(1);
});

test("a window can't write as the hub", async () => {
  await press(person, "refresh", {});
  expect((await press(ada, "refresh", {})).status).toBe(401);
  expect((await fetch(`${running.url}/sync/pull`, { method: "POST", body: "{}" })).status).toBe(401);
});

test("MCP clients get the same operations", async () => {
  expect((await post("/mcp", undefined, { jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(401);
  const ask = async (method: string, params = {}) => (await (await post("/mcp", ada, { jsonrpc: "2.0", id: 1, method, params })).json()) as any;
  expect((await ask("initialize", { protocolVersion: "2025-06-18" })).result.protocolVersion).toBe("2025-06-18");
  expect((await ask("tools/list")).result.tools.map((tool: any) => tool.name)).toContain("ask_human");
  expect(JSON.parse((await ask("tools/call", { name: "whoami" })).result.content[0].text).agent).toBe("ada");
  expect((await ask("tools/call", { name: "get_task", arguments: { task: "no" } })).result.isError).toBe(true);
  expect((await post("/mcp", ada, { jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
});

/** What a tool shows to the person. */
const shown = async (key: string, name: string, input: unknown = {}) => {
  const response = await post("/mcp", key, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: input } });
  return ((await response.json()) as any).result;
};
const blockOf = (result: any, kind: string, title?: string) => result.structuredContent.blocks.find((one: any) => one.kind === kind && (title === undefined || one.title === title));

test("tools for coding find the card, and which tools have one", async () => {
  const ask = async (method: string, params = {}) => ((await (await post("/mcp", ada, { jsonrpc: "2.0", id: 1, method, params })).json()) as any).result;
  expect((await ask("initialize")).capabilities.extensions["io.modelcontextprotocol/ui"].mimeTypes).toEqual(["text/html;profile=mcp-app"]);
  const { tools } = await ask("tools/list");
  const uiOf = (name: string) => tools.find((tool: any) => tool.name === name)._meta?.ui;
  for (const name of ["ask_human", "show_change", "show_work", "show_question", "show_view"]) expect(uiOf(name)).toEqual({ resourceUri: "ui://vein/card.html" });
  expect(uiOf("get_change")).toBeUndefined();
  expect(uiOf("read_patch")).toEqual({ visibility: ["app"] });
  const { contents: [page] } = await ask("resources/read", { uri: (await ask("resources/list")).resources[0].uri });
  expect(page).toMatchObject({ uri: "ui://vein/card.html", mimeType: "text/html;profile=mcp-app" });
  expect(page.text).toStartWith("<!doctype html>");
});

test("the version of MCP without a handshake works, and its headers have to match", async () => {
  const send = (method: string, params: object, headers: Record<string, string>, version = "2026-07-28") =>
    fetch(`${running.url}/mcp`, {
      method: "POST",
      headers: { Authorization: `Bearer ${ada}`, "MCP-Protocol-Version": version, ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": version } } }),
    });
  const read = async (response: Response) => (await response.json()) as any;
  const found = await read(await send("server/discover", {}, { "Mcp-Method": "server/discover" }));
  expect(found.result).toMatchObject({ resultType: "complete", supportedVersions: ["2026-07-28"] });
  const who = await read(await send("tools/call", { name: "whoami" }, { "Mcp-Method": "tools/call", "Mcp-Name": `=?base64?${btoa("whoami")}?=` }));
  expect(who.result).toMatchObject({ resultType: "complete", content: [{ type: "text" }] });

  const wrong = await send("tools/call", { name: "whoami" }, { "Mcp-Method": "tools/call", "Mcp-Name": "list_tasks" });
  expect([wrong.status, (await read(wrong)).error.code]).toEqual([400, -32020]);
  const newer = await send("tools/list", {}, { "Mcp-Method": "tools/list" }, "2030-01-01");
  expect([newer.status, (await read(newer)).error]).toMatchObject([400, { code: -32022, data: { supported: ["2026-07-28"] } }]);
  expect((await send("ping", {}, { "Mcp-Method": "ping" })).status).toBe(404);
});

test("a card shows how a change does, and the code of a file when someone opens it", async () => {
  const { bundle_id: id } = await land(ada, { "api/shipping.ts": "export const free = 5000;\n" }, "Ship for free over 50", { domain: "api" });
  await settled(() => Boolean(change(id)));
  const first = await shown(ada, "show_change", { change: id });
  expect(first.structuredContent).toMatchObject({ title: "Ship for free over 50", look: { label: "Checking" }, live: true, link: `http://hub.example/changes/${id}`, again: { name: "show_change", arguments: { change: id } } });
  expect(blockOf(first, "files").items).toEqual([{ path: "api/shipping.ts", added: 1, removed: 0, isNew: true, isGone: false }]);
  expect(JSON.stringify(first)).not.toContain("free = 5000");
  expect((await shown(ada, "read_patch", { change: id, path: "api/shipping.ts" })).structuredContent.diff).toContain("+export const free = 5000;");
  expect((await shown(ada, "read_patch", { change: id, path: "api/cart.ts" })).isError).toBe(true);

  await shop.engine.tick();
  await running.mirror.readAll();
  const after = await shown(ada, "show_change", { change: id });
  expect(after.structuredContent).toMatchObject({ look: { label: "Passed" }, live: false });
  expect(blockOf(after, "rows", "Checks").items.map((row: any) => [row.title, row.look.label])).toEqual([["types", "Passed"], ["end-to-end", "Passed"]]);
  // Tools without cards only get the text.
  expect(JSON.parse(after.content[0].text)).toMatchObject({ status: "Passed", link: `http://hub.example/changes/${id}` });
});

test("a card can answer a plain question in the chat, but never let a change land", async () => {
  const asked = await shown(ada, "ask_human", { question: "Which currency?", options: [{ label: "Dollars" }, { label: "Euros" }] });
  const id = JSON.parse(asked.content[0].text).id;
  expect(blockOf(asked, "question").options[1].act).toMatchObject({ does: "say", what: `My answer to “Which currency?” (${id}): Euros` });
  await call(ada, "withdraw_question", { question: id });
  expect((await shown(ada, "show_question", { question: id })).structuredContent).toMatchObject({ look: { label: "Closed" }, live: false });

  await landHead(await edit(join(dir, "migration"), clone(ada), { "infra/migrations/002.sql": "DROP TABLE orders;\n" }), at(ada), { intent: "Drop orders", domain: "infra" });
  const [approval] = decisions().filter(({ kind }) => kind === "approval");
  const card = await shown(ada, "show_question", { question: approval!.id });
  expect(blockOf(card, "question").options.map(({ act }: any) => act)).toEqual([undefined, undefined]);
  expect(blockOf(card, "acts").items).toMatchObject([{ label: "Decide in Vein", does: "open" }]);
});

test("an agent puts a card together, and what it says about Vein's things comes from the hub", async () => {
  const { body: task } = await call(ada, "create_task", { repo: "shop", title: "Free shipping" });
  const view = await shown(ada, "show_view", {
    title: "This week",
    blocks: [
      { type: "text", text: "Going **well**." },
      { type: "bars", title: "Build time", unit: "s", items: [{ label: "Before", value: 90 }] },
      { type: "tasks", repo: "shop", items: [{ title: "Made up" }] },
      { type: "choices", items: ["Plan next week"] },
    ],
  });
  expect(view.structuredContent).toMatchObject({ detail: "Put together by ada", live: true });
  expect(blockOf(view, "bars").items).toEqual([{ label: "Before", value: 90, says: "90 s" }]);
  const { items } = blockOf(view, "rows", "Tasks");
  expect(items[0]).toMatchObject({ title: "Free shipping", acts: [{ label: "Start", does: "say" }] });
  expect(items[0].acts[0].what).toContain(task.id);
  expect(JSON.stringify(items)).not.toContain("Made up");

  const refused = async (blocks: unknown) => (await shown(ada, "show_view", { title: "This week", blocks })).content[0].text;
  expect(await refused([{ type: "html" }])).toStartWith('The "type" of each block must be one of text, facts');
  expect(await refused([{ type: "constructor" }])).toStartWith('The "type" of each block');
  expect(await refused([{ type: "table", columns: ["A", "B"], rows: [["1"]] }])).toBe("Each row of a table block must have as many cells as there are columns");
  expect(await refused([{ type: "change", id: "no" }])).toBe("There is no change no");
});

test("the overview has what needs the person first", async () => {
  await call(ada, "create_task", { repo: "shop", title: "Free shipping" });
  await call(ada, "ask_human", { repo: "shop", question: "Which currency?" });
  const { structuredContent: card } = await shown(bob, "show_work", { repo: "shop" });
  expect(card.blocks.map(({ title }: any) => title).slice(0, 2)).toEqual(["Needs you", "Tasks"]);
  expect((await shown(bob, "show_work", { repo: "no" })).isError).toBe(true);
});

test("Git can clone with a key, but can't push", async () => {
  expect((await sh(dir, ["git", "clone", "-q", `${running.url}/r/shop.git`, "no"], { GIT_TERMINAL_PROMPT: "0" })).code).not.toBe(0);
  const work = await edit(join(dir, "clone"), running.url.replace("//", `//ada:${ada}@`) + "/r/shop.git", { "api/new.ts": "export {};\n" });
  expect(await Bun.file(join(work, "api/cart.ts")).exists()).toBe(true);
  expect((await sh(work, ["git", "push", "origin", "HEAD:main"])).code).not.toBe(0);
});

test("a change lands under the name of the key that landed it, and shows its checks", async () => {
  const { body: task } = await call(ada, "create_task", { repo: "shop", title: "Free shipping" });
  const result = await land(ada, { "api/shipping.ts": "export const free = 5000;\n" }, "Ship for free over 50", { domain: "api", thread: task.id, transcript: "user: make it free" });
  expect(result.admitted).toBe(true);
  await settled(() => Boolean(change(result.bundle_id)));
  expect(change(result.bundle_id)).toMatchObject({ agent: "ada", taskId: task.id, state: "admitted", files: 1, added: 1, transcript: "user: make it free" });
  expect(running.hub.row("trees", "shop")!.paths).toContain("api/shipping.ts");

  await shop.engine.tick();
  await running.mirror.readAll();
  expect(change(result.bundle_id).state).toBe("verified");
  expect(running.hub.rows("checks").sort((a, b) => a.order - b.order).map(({ name, central }) => [name, central])).toEqual([["types", false], ["end-to-end", true]]);
});

test("a change that can't be undone waits for a person, and a different edit asks again", async () => {
  const work = await edit(join(dir, "migration"), clone(ada), { "infra/migrations/002.sql": "DROP TABLE orders;\n" });
  const first = await landHead(work, at(ada), { intent: "Drop orders", domain: "infra" });
  expect(first).toMatchObject({ admitted: false, state: "PendingAdmission" });
  expect(shop.engine.bundles.size).toBe(0);
  expect(decisions()).toHaveLength(1);
  const [approval] = decisions();
  expect(approval).toMatchObject({ kind: "approval", agent: "ada" });
  expect(approval!.context).toContain("infra/migrations/002.sql");
  expect(approval!.diff).toContain("+DROP TABLE orders;");

  await landHead(work, at(ada), { intent: "Drop orders", domain: "infra" });
  expect(decisions()).toHaveLength(1);
  await press(person, "answer", { decisionId: approval!.id, choice: 0, note: "" });

  const other = await land(ada, { "infra/migrations/002.sql": "DROP TABLE customers;\n" }, "Drop orders", { domain: "infra" });
  expect(other.admitted).toBe(false);
  expect(decisions()).toHaveLength(2);

  // Trunk moved and the agent rebased, but the edit is the same one.
  expect((await land(bob, { "web/a.html": "<p>\n" }, "Add a page", { domain: "web" })).admitted).toBe(true);
  await ok(work, "git", "pull", "-q", "--rebase", "origin", "main");
  expect((await landHead(work, at(ada), { intent: "Drop orders", domain: "infra" })).admitted).toBe(true);
});

test("a person can say no to a change", async () => {
  const work = await edit(join(dir, "migration"), clone(ada), { "infra/migrations/002.sql": "DROP TABLE orders;\n" });
  await landHead(work, at(ada), { intent: "Drop orders", domain: "infra" });
  await press(person, "answer", { decisionId: decisions()[0]!.id, choice: 1, note: "We need those" });
  const result = await landHead(work, at(ada), { intent: "Drop orders", domain: "infra" });
  expect(result).toMatchObject({ admitted: false, state: "Rejected" });
  expect(result.reason).toContain("We need those");
});

test("people read a change before it lands, and what they said goes with it when it does", async () => {
  const work = await edit(join(dir, "migration"), clone(ada), { "infra/migrations/002.sql": "DROP TABLE orders;\n" });
  const landing = { intent: "Drop orders\n\nNobody reads them.", domain: "infra" };
  expect((await landHead(work, at(ada), landing)).admitted).toBe(false);
  const id = decisions()[0]!.changeId;
  expect(change(id)).toMatchObject({ state: "proposed", agent: "ada", title: "Drop orders", body: "Nobody reads them.", files: 1, added: 1 });
  expect(running.hub.rows("commits").filter((one) => one.changeId === id)).toHaveLength(1);

  const path = "infra/migrations/002.sql";
  await call(ada, "write_chapter", { change: id, title: "The table", text: "It goes.", files: path });
  await call(bob, "report_finding", { change: id, path, line: 1, priority: "P0", title: "Orders are gone", body: "For good." });
  await press(person, "note", { id: "note_1", changeId: id, path, line: 1, findingId: "", text: " Fine by me. " });
  await press(person, "setRead", { changeId: id, what: path, on: true });
  await press(person, "answer", { decisionId: decisions()[0]!.id, choice: 0, note: "" });
  expect(change(id).state).toBe("approved");

  const { bundle_id: landed } = await landHead(work, at(ada), landing);
  await settled(() => Boolean(change(landed)));
  expect(change(id)).toBeUndefined();
  for (const table of ["chapters", "findings", "notes", "reads"] as const) {
    expect(running.hub.rows(table).filter((one) => one.changeId === landed)).toHaveLength(1);
  }
  expect(running.hub.rows("notes")[0]).toMatchObject({ by: "Zack", text: "Fine by me." });
  expect(decisions()[0]!.changeId).toBe(landed);
});

test("agents write the guide of their own change, and talk about each other's", async () => {
  const { bundle_id: id } = await land(ada, { "api/new.ts": "export {};\n" }, "Add a file", { domain: "api" });
  await settled(() => Boolean(change(id)));
  const chapter = { change: id, title: "All of it", text: "One file.", files: "api/new.ts\n\n" };
  expect((await call(bob, "write_chapter", chapter)).status).toBe(403);
  expect((await call(ada, "write_chapter", chapter)).body.chapter).toBe(1);
  expect(running.hub.rows("chapters")[0]!.files).toEqual(["api/new.ts"]);

  const finding = { change: id, path: "api/new.ts", line: 1, title: "It is empty", body: "Remove it." };
  expect((await call(bob, "report_finding", { ...finding, priority: "bad" })).status).toBe(400);
  const { body } = await call(bob, "report_finding", { ...finding, priority: "P2" });
  const cleo = running.hub.keys.addAgent("cleo");
  expect((await call(cleo, "resolve_finding", { finding: body.finding, why: "No." })).status).toBe(403);
  await call(ada, "resolve_finding", { finding: body.finding, why: "It is for later." });
  await call(ada, "note_change", { change: id, text: "Ready to read." });
  const seen = (await call(bob, "get_change", { change: id })).body;
  expect(seen.findings).toMatchObject([{ by: "bob", priority: "P2", resolved: true }]);
  expect(seen.notes.map(({ text }: any) => text).sort()).toEqual(["It is for later.", "Ready to read."]);
  expect((await call(ada, "note_change", { change: "no", text: "Hello" })).status).toBe(404);
});

test("a person links a change to a task of the same repo, and it stays linked", async () => {
  const { bundle_id: id } = await land(ada, { "api/new.ts": "export {};\n" }, "Add a file", { domain: "api" });
  await settled(() => Boolean(change(id)));
  const { body: task } = await call(ada, "create_task", { repo: "shop", title: "Add files" });
  await press(person, "linkTask", { changeId: id, taskId: "no" });
  expect(change(id).taskId).toBe("");
  await press(person, "linkTask", { changeId: id, taskId: task.id });
  await shop.engine.tick();
  await running.mirror.readAll();
  expect(change(id)).toMatchObject({ state: "verified", taskId: task.id });
});

test("commits that the hub can't read don't get past it", async () => {
  const response = await post("/r/shop/bundles/land", ada, { bundle: { id: "bnd_x", context: {} }, receipts: [], git_bundle_b64: "bm90IGEgYnVuZGxl" });
  expect(response.status).toBe(409);
  expect(shop.engine.bundles.size).toBe(0);
});

test("when the hub can't save the question, it doesn't blame the commits or land them", async () => {
  running.hub.ask = () => {
    throw new Error("disk full");
  };
  const work = await edit(join(dir, "migration"), clone(ada), { "infra/migrations/002.sql": "DROP TABLE orders;\n" });
  const failure = await landHead(work, at(ada), { intent: "Drop orders", domain: "infra" }).then((result) => JSON.stringify(result), String);
  expect(failure).not.toContain("Rebase");
  expect(shop.engine.bundles.size).toBe(0);
  expect(decisions()).toHaveLength(0);
});

test("an agent can't do what is for a person or for vein-server", async () => {
  const transition = (action: string) => post("/r/shop/quarantine/bnd_x/transition", ada, { action });
  expect((await transition("Abandon")).status).toBe(403);
  expect((await transition("ParkWaiting")).status).toBe(403);
  expect((await transition("ClaimFix")).status).toBe(404);
  expect((await post("/r/shop/receipts", ada, { trust_tier: "CentralTrusted" })).status).toBe(403);
  expect((await post("/r/shop/incidents/doomed", ada, { bundle_id: "b1" })).status).toBe(403);
  expect((await post("/r/shop/verify/batch", ada, {})).status).toBe(404);
  expect((await post("/r/shop/train/tick", undefined, {})).status).toBe(401);
});

/** Lands a broken change and uses up its automatic fixes. */
async function giveUp(): Promise<string> {
  const { bundle_id: id } = await land(ada, { "api/tax.ts": "// BROKEN\n" }, "Add tax", { domain: "api" });
  await shop.engine.tick();
  for (const action of ["ClaimFix", "FixFailed", "ClaimFix", "FixFailed"]) expect((await post(`/r/shop/quarantine/${id}/transition`, bob, { action })).status).toBe(200);
  await running.mirror.readAll();
  expect(change(id).state).toBe("needs_hil");
  return id;
}

test("a change that agents can't fix asks a person once, and trying again opens a task", async () => {
  const id = await giveUp();
  await running.mirror.readAll();
  const open = decisions().filter(({ status }) => status === "open");
  expect(open).toHaveLength(1);
  expect(open[0]!.context).toContain("got NaN");
  await press(person, "answer", { decisionId: open[0]!.id, choice: 0, note: "Use whole cents" });
  await settled(() => running.hub.rows("tasks").length === 1 && change(id).state === "abandoned");
  expect(running.hub.rows("tasks")[0]).toMatchObject({ title: "Add tax", status: "open" });
  expect(running.hub.rows("tasks")[0]!.body).toContain("Use whole cents");
});

test("a parked change stays until a person sends it back", async () => {
  const id = await giveUp();
  await press(person, "answer", { decisionId: decisions()[0]!.id, choice: 1, note: "" });
  await settled(() => change(id).state === "waiting");
  await press(person, "unpark", { changeId: id, drop: false });
  await settled(() => shop.engine.bundles.get(id)!.state === "Quarantined");
  await settled(() => change(id).state === "quarantined");
});

test("revoking an agent stops its key and frees its tasks", async () => {
  const { body: task } = await call(ada, "create_task", { repo: "shop", title: "Add a discount" });
  await call(ada, "claim_task", { task: task.id });
  await press(person, "revokeAgent", { name: "ada" });
  expect((await call(ada, "whoami")).status).toBe(401);
  expect(running.hub.row("tasks", task.id)).toMatchObject({ status: "open", agent: "" });
});

test("opening a file reads it from trunk, and nothing outside the repo", async () => {
  await press(person, "openFile", { repo: "shop", path: "api/cart.ts" });
  expect(running.hub.row("files", "shop:api/cart.ts")!.content).toContain("export function total");
  await press(person, "openFile", { repo: "shop", path: "../../etc/passwd" });
  expect(running.hub.row("files", "shop:../../etc/passwd")!.content).toBe("");
});

test("the code still shows while vein-server is down, and everything is there after a restart", async () => {
  const { body: task } = await call(ada, "create_task", { repo: "shop", title: "Stay" });
  await shop.engine.stop();
  await running.mirror.readAll();
  expect(running.hub.row("repos", "shop")).toMatchObject({ engineOnline: false, problem: "" });
  await running.stop();
  await start();
  expect(running.hub.row("tasks", task.id)!.title).toBe("Stay");
  expect((await call(ada, "whoami")).status).toBe(200);
});

test("a repo that can't be read says why", async () => {
  await running.stop();
  await start(join(dir, "nowhere.git"));
  expect(running.hub.row("repos", "shop")!.problem).not.toBe("");
});
