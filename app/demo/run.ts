// bun run demo: a hub with a made-up company, its agents, and questions for you. Only the change that waits for a review is real.
import { operations } from "../hub/operations";
import { startHub } from "../hub/server";
import { pushBranches } from "./branches";
import { landHead } from "./land";
import { edit, seedRepo } from "./seed";
import { applyReview, readReview } from "./review";
import { edits, worlds } from "./world";
import { join, remove, tempFolder } from "../hub/files";

const app = join(import.meta.dir, "..");
if (!(await Bun.file(join(app, "dist/web/index.html")).exists()) || !(await Bun.file(join(app, "dist/card.html")).exists())) {
  const build = Bun.spawn(["bun", "run", "web"], { cwd: app, stdout: "inherit", stderr: "inherit" });
  if ((await build.exited) !== 0) process.exit(1);
}

const dir = await tempFolder("vein-demo-");
const review = await readReview();
worlds.vein = {
  description: "Lands what agents write, and takes out what breaks",
  files: review.base,
  train: {
    repo: "vein", trunk: "main", max_fix_attempts: 2, irreversible_paths: ["app/**", "deploy/**"],
    domains: [{ name: "app", paths: ["**"], tier1_checks: [{ name: "files", command: "test -f README.md" }], tier2_checks: [{ name: "files", command: "test -f README.md" }] }],
  },
};
const repos = await Promise.all(Object.entries(worlds).map(async ([name, { description, files, train }]) => ({ name, description, ...(await seedRepo(dir, name, files, train)) })));
const port = Number(Bun.env.PORT ?? 4300);
const { hub, mirror, url, stop } = await startHub({
  person: "You", url: `http://127.0.0.1:${port}`, port, hostname: "127.0.0.1", data: join(dir, "hub"), pollMs: 1500,
  repos: repos.map(({ name, description, git, engine, trainFile }) => ({ name, description, git, engine: engine.url, train: trainFile })),
});

const keys = Object.fromEntries(["ada", "bob", "cleo", "dev"].map((name) => [name, hub.keys.addAgent(name)]));
async function call(agent: string, name: keyof typeof operations, input: unknown): Promise<any> {
  const response = await fetch(`${url}/api/${name}`, { method: "POST", headers: { Authorization: `Bearer ${keys[agent]}` }, body: JSON.stringify(input) });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}
async function settle() {
  for (const { engine } of repos) await engine.tick();
  await mirror.readAll();
}
let clones = 0;
async function land(agent: string, repo: string, files: Record<string, string>, change: { intent: string; domain: string; thread?: string; transcript?: string }) {
  const work = await edit(join(dir, `clone-${++clones}`), `${url}/as/${keys[agent]}/r/${repo}.git`, files);
  return landHead(work, `${url}/as/${keys[agent]}/r/${repo}`, change);
}
async function task(agent: string, repo: string, title: string, body: string) {
  const { id } = await call("cleo", "create_task", { repo, title, body });
  await call(agent, "claim_task", { task: id });
  return id as string;
}
async function finished(agent: string, repo: string, domain: string, title: string, body: string, files: Record<string, string>, summary: string) {
  const thread = await task(agent, repo, title, body);
  await land(agent, repo, files, { intent: title, domain, thread, transcript: `you: ${body}\n${agent}: ${summary}` });
  await settle();
  await call(agent, "finish_task", { task: thread, summary });
}

/** Moves all that happened so far into the past. */
function pass(minutes: number) {
  const by = minutes * 60_000;
  hub.write((tx) => {
    for (const { id, at } of tx.events.all()) tx.events.patch(id, { at: at - by });
    for (const { id, landedAt, startedAt } of tx.changes.all()) tx.changes.patch(id, { landedAt: landedAt - by, startedAt: startedAt && startedAt - by });
    for (const { id, createdAt, updatedAt } of tx.tasks.all()) tx.tasks.patch(id, { createdAt: createdAt - by, updatedAt: updatedAt - by });
    for (const { id, at } of tx.commits.all()) tx.commits.patch(id, { at: at - by });
    for (const { id, at } of tx.findings.all()) tx.findings.patch(id, { at: at - by });
    for (const { id, askedAt, answeredAt } of tx.decisions.all()) tx.decisions.patch(id, { askedAt: askedAt - by, answeredAt: answeredAt && answeredAt - by });
  });
}

await finished("dev", "handbook", "handbook", "Say who pays for returns", "Customers ask this every day.", edits.returns, "We pay, except for gift cards.");
pass(60 * 26);
await finished("cleo", "courier", "courier", "Keep long names on the label", "The printer cuts them off in the middle.", edits.label, "Each line now stops at 32 characters.");
pass(60 * 5);
await finished("ada", "shop", "web", "Show the number of things in the cart", "People can't tell whether pressing Add did anything.", edits.count, "The heading says how many things are in the cart.");
await call("bob", "create_task", { repo: "shop", title: "Search for products", body: "People leave when they can't find a thing." });
await call("dev", "create_task", { repo: "courier", title: "Warn when a parcel is heavier than the carrier allows", body: "The post takes up to 31.5 kg." });
pass(74);

const tax = await task("bob", "shop", "Add tax to the total", "5% on food and 20% on clothes. Books have none.");
const { bundle_id } = await land("bob", "shop", edits.tax, { intent: "Add tax to the total", domain: "api", thread: tax, transcript: "you: 5% on food and 20% on clothes. Books have none.\nbob: I'll look the rate up by the first part of the SKU." });
await settle();
for (const action of ["ClaimFix", "FixFailed", "ClaimFix", "FixFailed"]) {
  await fetch(`${url}/r/shop/quarantine/${bundle_id}/transition`, { method: "POST", headers: { Authorization: `Bearer ${keys.bob}` }, body: JSON.stringify({ action }) });
  await mirror.readAll();
}
pass(22);

const orders = await task("ada", "shop", "Delete orders after seven years", "The law says that we can't keep them longer.");
await land("ada", "shop", edits.orders, { intent: "Delete orders after seven years\nThis removes about 41,000 orders the first time that it runs.", domain: "infra", thread: orders });
pass(9);

const shipping = await task("cleo", "shop", "Ship for free over some amount", "Most shops like ours do this.");
await call("cleo", "ask_human", {
  task: shipping,
  question: "From what amount should shipping be free?",
  context: "The average order is $38. Shipping costs you about $6 an order.",
  options: [
    { label: "$50", consequence: "About 1 in 4 orders ships for free today." },
    { label: "$75", consequence: "About 1 in 10 orders ships for free today." },
  ],
  recommended: 0,
});
const adding = await applyReview(join(dir, "review"), `${url}/as/${keys.cleo}/r/vein.git`, review);
await landHead(adding, `${url}/as/${keys.cleo}/r/vein`, { intent: `${review.title}\n${review.body}`, domain: "app", transcript: "you: a new GitHub for agents, with people only when they are needed" });
const change = hub.rows("changes").find(({ repo }) => repo === "vein")!.id;
for (const { title, text, files } of review.chapters) await call("cleo", "write_chapter", { change, title, text, files: files.join("\n") });
for (const { path, start, end, priority, title, body, resolved } of review.findings) {
  const { finding } = await call("dev", "report_finding", { change, path, start, line: end, priority, title, body });
  if (resolved) hub.write((tx) => tx.findings.patch(finding, { resolved }));
}
await land("dev", "courier", edits.locker, { intent: "Offer parcel lockers", domain: "courier" });
await settle();
pass(16);
await pushBranches(join(dir, "branches"), repos.find(({ name }) => name === "shop")!.git);
await mirror.readAll();

console.log(`\nVein is at ${url}. The change in vein is real, and the rest is made up.\nSign in with ${hub.keys.personKey}\n\nCoding tools connect as ada to ${url}/mcp, with the bearer token ${keys.ada}`);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await stop();
    for (const { engine } of repos) await engine.stop();
    await remove(dir);
    process.exit(0);
  });
}
