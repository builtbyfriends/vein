// bun run demo: a hub with a made-up shop, its agents, and questions for you. Nothing here is real, vein-server included.
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { operations } from "../hub/operations";
import { startHub } from "../hub/server";
import { landHead } from "./land";
import { edit, seed } from "./seed";

const app = join(import.meta.dir, "..");
if (!existsSync(join(app, "dist/web/index.html"))) {
  const build = Bun.spawn(["bun", "run", "web"], { cwd: app, stdout: "inherit", stderr: "inherit" });
  if ((await build.exited) !== 0) process.exit(1);
}

const dir = await mkdtemp(join(tmpdir(), "vein-demo-"));
const shop = await seed(dir);
const port = Number(process.env.PORT ?? 4300);
const { hub, mirror, url, stop } = await startHub({
  person: "You", url: `http://127.0.0.1:${port}`, port, hostname: "127.0.0.1", data: join(dir, "hub"), pollMs: 1500,
  repos: [{ name: "shop", description: "A made-up online shop", git: shop.git, engine: shop.engine.url, train: shop.trainFile }],
});

const keys = Object.fromEntries(["ada", "bob", "cleo"].map((name) => [name, hub.keys.addAgent(name)]));
async function call(agent: string, name: keyof typeof operations, input: unknown): Promise<any> {
  const response = await fetch(`${url}/api/${name}`, { method: "POST", headers: { Authorization: `Bearer ${keys[agent]}` }, body: JSON.stringify(input) });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}
let clones = 0;
async function land(agent: string, files: Record<string, string>, change: { intent: string; domain: string; thread?: string; transcript?: string }) {
  const work = await edit(join(dir, `clone-${++clones}`), `${url}/as/${keys[agent]}/r/shop.git`, files);
  return landHead(work, `${url}/as/${keys[agent]}/r/shop`, change);
}
async function task(agent: string, title: string, body: string) {
  const { id } = await call("cleo", "create_task", { repo: "shop", title, body });
  await call(agent, "claim_task", { task: id });
  return id as string;
}

const cart = await task("ada", "Show the number of things in the cart", "People can't tell whether pressing Add did anything.");
await land("ada", { "web/cart.html": "<h1>Your cart (3)</h1>\n<button>Pay</button>\n" }, { intent: "Show the number of things in the cart", domain: "web", thread: cart, transcript: "you: people can't tell whether pressing Add did anything\nada: I'll put the count in the heading." });
await call("ada", "finish_task", { task: cart, summary: "The heading says how many things are in the cart." });
await shop.engine.tick();
await mirror.readAll();

const tax = await task("bob", "Add tax to the total", "20% on everything except books.");
const { bundle_id } = await land("bob", { "api/tax.ts": "// BROKEN: a cart without books has no rate yet\nexport const rate = undefined;\n" }, { intent: "Add tax to the total", domain: "api", thread: tax });
await shop.engine.tick();
await mirror.readAll();
for (const action of ["ClaimFix", "FixFailed", "ClaimFix", "FixFailed"]) {
  await fetch(`${url}/r/shop/quarantine/${bundle_id}/transition`, { method: "POST", headers: { Authorization: `Bearer ${keys.bob}` }, body: JSON.stringify({ action }) });
  await mirror.readAll();
}

const orders = await task("ada", "Delete orders after seven years", "The law says that we can't keep them longer.");
await land("ada", { "infra/migrations/002_old_orders.sql": "DELETE FROM orders WHERE created_at < now() - INTERVAL '7 years';\n" }, { intent: "Delete orders after seven years\nThis removes about 41,000 orders the first time that it runs.", domain: "infra", thread: orders });

const shipping = await task("cleo", "Ship for free over some amount", "Most shops like ours do this.");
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
await call("bob", "create_task", { repo: "shop", title: "Search for products", body: "People leave when they can't find a thing." });

console.log(`\nVein is at ${url}. Everything in it is made up.\nSign in with ${hub.keys.personKey}`);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await stop();
    await shop.engine.stop();
    await rm(dir, { recursive: true, force: true });
    process.exit(0);
  });
}
