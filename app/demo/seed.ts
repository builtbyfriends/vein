// A small repo with a vein-server stand-in, for the demo and the tests.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { ok, startEngine, type TrainFile } from "./engine";

const FILES: Record<string, string> = {
  "README.md": "# Shop\n\nThe online shop. `api/` answers requests, `web/` is the site, and `infra/` holds the database.\n",
  "api/cart.ts": "export interface Line {\n  price: number;\n  quantity: number;\n}\n\nexport function total(lines: Line[]): number {\n  return lines.reduce((sum, line) => sum + line.price * line.quantity, 0);\n}\n",
  "api/server.ts": 'import { total } from "./cart";\n\nexport const routes = { "/cart/total": total };\n',
  "web/cart.html": "<h1>Your cart</h1>\n<button>Pay</button>\n",
  "infra/migrations/001_orders.sql": "CREATE TABLE orders (id TEXT PRIMARY KEY, total INTEGER NOT NULL);\n",
};

export async function seedRepo(dir: string, name: string, files: Record<string, string>, train: TrainFile) {
  const work = join(dir, `seed-${name}`);
  const git = join(dir, `${name}.git`);
  await mkdir(work, { recursive: true });
  await ok(work, "git", "init", "-q", "-b", train.trunk);
  for (const [path, text] of Object.entries(files)) await Bun.write(join(work, path), text);
  await ok(work, "git", "add", "-A");
  await ok(work, "git", "commit", "-q", "-m", `Start ${name}`);
  await ok(dir, "git", "clone", "-q", "--bare", work, git);
  const trainFile = join(dir, `${name}.train.json`);
  await Bun.write(trainFile, JSON.stringify(train, null, 2));
  return { git, trainFile, engine: startEngine(git, train) };
}

export async function seed(dir: string) {
  const train: TrainFile = {
    repo: "shop",
    trunk: "main",
    max_fix_attempts: 2,
    irreversible_paths: ["infra/migrations/**"],
    domains: [
      // The central check is stricter, as end-to-end tests are.
      { name: "api", paths: ["api/**"], tier1_checks: [{ name: "types", command: "test -f api/cart.ts" }], tier2_checks: [{ name: "end-to-end", command: "! grep -rn BROKEN api || { echo 'cart total: expected 1998, got NaN'; exit 1; }" }] },
      { name: "web", paths: ["web/**"], tier1_checks: [{ name: "html", command: "grep -q '<h1>' web/cart.html" }], tier2_checks: [{ name: "browser", command: "echo '14 pages passed'" }] },
      { name: "infra", paths: ["infra/**"], tier1_checks: [{ name: "sql", command: "ls infra/migrations/*.sql" }], tier2_checks: [{ name: "migrate", command: "echo 'migrated an empty database'" }] },
    ],
  };
  return seedRepo(dir, "shop", FILES, train);
}

/** An agent's own clone, with one commit that isn't on trunk yet. */
export async function edit(dir: string, clone: string, files: Record<string, string>) {
  await mkdir(dir, { recursive: true });
  await ok(dir, "git", "clone", "-q", clone, ".");
  for (const [path, text] of Object.entries(files)) await Bun.write(join(dir, path), text);
  await ok(dir, "git", "add", "-A");
  await ok(dir, "git", "commit", "-q", "-m", "Work in progress");
  return dir;
}
