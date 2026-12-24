// The made-up company in the demo: its repositories, and what its agents change in them.
import type { TrainFile } from "./engine";

export interface World {
  description: string;
  files: Record<string, string>;
  train: TrainFile;
}
const check = (name: string, command: string) => ({ name, command });

const cart = `export interface Line {
  sku: string;
  price: number;
  quantity: number;
}

/** In cents. */
export function subtotal(lines: Line[]): number {
  return lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
}

export function total(lines: Line[]): number {
  return subtotal(lines);
}
`;
const cartTest = `import { expect, test } from "bun:test";
import { total } from "./cart";

test("an empty cart costs nothing", () => {
  expect(total([])).toBe(0);
});

test("a cart with a book has no tax on the book", () => {
  expect(total([{ sku: "book-41", price: 1998, quantity: 1 }])).toBe(1998);
});
`;

export const worlds: Record<string, World> = {
  shop: {
    description: "The online shop",
    files: {
      "README.md": "# Shop\n\nThe online shop. `api/` answers requests, `web/` is the site, and `infra/` holds the database.\n\n## Work on it\n\n```sh\nbun install\nbun run dev\n```\n\n- Prices are in cents, everywhere.\n- A migration can't be taken back, so it always waits for a person.\n",
      "package.json": '{\n  "name": "shop",\n  "scripts": { "dev": "bun api/server.ts", "test": "bun test api" }\n}\n',
      "api/cart.ts": cart,
      "api/cart.test.ts": cartTest,
      "api/server.ts": 'import { total } from "./cart";\n\nBun.serve({\n  routes: {\n    "/cart/total": async (request) => Response.json({ total: total(await request.json()) }),\n  },\n});\n',
      "web/cart.html": '<main>\n  <h1>Your cart</h1>\n  <ul id="lines"></ul>\n  <button>Pay</button>\n</main>\n',
      "infra/migrations/001_orders.sql": "CREATE TABLE orders (\n  id TEXT PRIMARY KEY,\n  total INTEGER NOT NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT now()\n);\n",
    },
    train: {
      repo: "shop", trunk: "main", max_fix_attempts: 2, irreversible_paths: ["infra/migrations/**"],
      domains: [
        { name: "api", paths: ["api/**"], tier1_checks: [check("types", "test -f api/cart.ts")], tier2_checks: [check("end-to-end", "bun test api")] },
        { name: "web", paths: ["web/**"], tier1_checks: [check("html", "grep -q '<h1>' web/cart.html")], tier2_checks: [check("browser", "echo '14 pages passed'")] },
        { name: "infra", paths: ["infra/**"], tier1_checks: [check("sql", "ls infra/migrations/*.sql")], tier2_checks: [check("migrate", "echo 'migrated an empty database'")] },
      ],
    },
  },
  courier: {
    description: "Picks a carrier for each parcel and prints its label",
    files: {
      "README.md": "# Courier\n\nPicks the cheapest carrier that arrives in time, and prints the label.\n",
      "src/rates.ts": 'export const carriers = [\n  { name: "post", cents: 590, days: 4 },\n  { name: "express", cents: 1490, days: 1 },\n];\n\nexport const pick = (days: number) => carriers.filter((one) => one.days <= days).sort((a, b) => a.cents - b.cents)[0];\n',
      "src/label.ts": "export const label = (name: string, street: string) => `${name}\\n${street}`;\n",
    },
    train: {
      repo: "courier", trunk: "main", max_fix_attempts: 2, irreversible_paths: [],
      domains: [{ name: "courier", paths: ["**"], tier1_checks: [check("types", "test -f src/rates.ts")], tier2_checks: [check("unit", "echo '31 tests passed'")] }],
    },
  },
  handbook: {
    description: "How we work, and what we promised customers",
    files: { "README.md": "# Handbook\n\nStart with **returns**. It is what customers ask about most.\n", "returns.md": "# Returns\n\nPeople can send anything back within 30 days.\n" },
    train: {
      repo: "handbook", trunk: "main", max_fix_attempts: 2, irreversible_paths: [],
      domains: [{ name: "handbook", paths: ["**"], tier1_checks: [check("links", "test -f README.md")], tier2_checks: [check("spelling", "echo 'no mistakes found'")] }],
    },
  },
};

export const edits = {
  count: { "web/cart.html": '<main>\n  <h1>Your cart <span id="count">0</span></h1>\n  <ul id="lines"></ul>\n  <button>Pay</button>\n</main>\n<script>\n  document.addEventListener("cart", (event) => {\n    count.textContent = event.detail.length;\n  });\n</script>\n' },
  tax: {
    "api/tax.ts": 'import type { Line } from "./cart";\n\nconst RATES: Record<string, number> = { food: 0.05, clothes: 0.2 };\n\n/** Books have no tax. */\nexport function tax(line: Line): number {\n  const [kind] = line.sku.split("-");\n  return Math.round(line.price * line.quantity * RATES[kind]);\n}\n',
    "api/cart.ts": cart.replace("export interface", 'import { tax } from "./tax";\n\nexport interface').replace("  return subtotal(lines);", "  return subtotal(lines) + lines.reduce((sum, line) => sum + tax(line), 0);"),
  },
  orders: { "infra/migrations/002_old_orders.sql": "-- The law gives us seven years.\nDELETE FROM orders\nWHERE created_at < now() - INTERVAL '7 years';\n\nCREATE INDEX orders_created_at ON orders (created_at);\n" },
  locker: { "src/rates.ts": 'export const carriers = [\n  { name: "post", cents: 590, days: 4 },\n  { name: "locker", cents: 390, days: 3 },\n  { name: "express", cents: 1490, days: 1 },\n];\n\nexport const pick = (days: number) => carriers.filter((one) => one.days <= days).sort((a, b) => a.cents - b.cents)[0];\n' },
  label: { "src/label.ts": "/** The printer cuts off after 32 characters. */\nconst fit = (text: string) => text.slice(0, 32);\n\nexport const label = (name: string, street: string) => `${fit(name)}\\n${fit(street)}`;\n" },
  returns: { "returns.md": "# Returns\n\nPeople can send anything back within 30 days. We pay for the label.\n\nGift cards are the one exception.\n" },
};
