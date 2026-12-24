// The server that `doomed test`, `doomed explore`, and `doomed screen` use. The real one is in hub/.
import { createSyncServer, memorySyncBackend, reject } from "doomed/server";
import { sync } from "./sync";

const at = 1_798_000_000_000;
const diff = `diff --git a/api/tax.ts b/api/tax.ts
new file mode 100644
--- /dev/null
+++ b/api/tax.ts
@@ -0,0 +1,2 @@
+export const rate = 0.2;
+export const tax = (total: number) => total * rate;`;

const change = { repo: "shop", domain: "api", author: "Zack", taskId: "", irreversible: false, entangled: false, diverged: false, attempts: 0, maxAttempts: 3, added: 2, removed: 0, files: 1, diff, transcript: "user: add tax" };
const decision = { repo: "shop", taskId: "", changeId: "", diff: "", status: "open", choice: -1, answer: "", note: "", answeredAt: 0, recommended: -1 };

const seed = {
  repos: [{ id: "shop", description: "The online shop", trunk: "main", headSha: "4f1c2d3e4a5b", cloneUrl: "http://127.0.0.1:4300/r/shop.git", engineOnline: true, readOnly: false, problem: "", upstream: "" }],
  domains: [{ id: "shop:api", repo: "shop", name: "api", lkgrSha: "4f1c2d3e4a5b", pending: 1, broken: 0 }],
  trees: [{ id: "shop", sha: "4f1c2d3e4a5b", paths: "README.md\napi/cart.ts\napi/tax.ts\nweb/cart.html", more: 0 }],
  files: [{ id: "shop:README.md", repo: "shop", path: "README.md", sha: "4f1c2d3e4a5b", content: "# Shop", note: "" }],
  changes: [
    { ...change, id: "bnd_tax", title: "Add tax to the total", state: "needs_hil", agent: "ada", commitSha: "a1b2c3d4e5f6", attempts: 3, landedAt: at - 7_200_000 },
    { ...change, id: "bnd_menu", title: "Add a menu", state: "verified", agent: "bob", commitSha: "b1b2c3d4e5f6", taskId: "task_menu", landedAt: at - 3_600_000 },
    { ...change, id: "bnd_font", title: "Change the font", state: "waiting", agent: "bob", commitSha: "c1b2c3d4e5f6", landedAt: at - 9_600_000 },
  ],
  checks: [
    { id: "rcp_1", changeId: "bnd_tax", order: 0, name: "types", command: "tsc", central: false, exitCode: 0, durationMs: 900, runner: "ada", log: "" },
    { id: "rcp_2", changeId: "bnd_tax", order: 1, name: "end-to-end", command: "bun e2e", central: true, exitCode: 1, durationMs: 42_000, runner: "central", log: "expected 1998, got NaN" },
  ],
  tasks: [
    { id: "task_menu", repo: "shop", title: "Add a menu", body: "On every page.", status: "working", agent: "bob", createdBy: "Zack", createdAt: at - 9_000_000, updatedAt: at - 3_600_000 },
    { id: "task_search", repo: "shop", title: "Search for products", body: "", status: "open", agent: "", createdBy: "ada", createdAt: at - 8_000_000, updatedAt: at - 8_000_000 },
  ],
  decisions: [
    { ...decision, id: "ask_menu", kind: "question", agent: "bob", taskId: "task_menu", question: "Where should the menu go?", context: "Both fit on a phone.", options: [{ label: "On top", consequence: "It pushes the page down." }, { label: "On the left", consequence: "It hides on phones." }], recommended: 0, askedAt: at - 600_000 },
    { ...decision, id: "ask_tax", kind: "escalation", agent: "", changeId: "bnd_tax", question: "What should happen with “Add tax to the total”?", context: "3 of 3 automatic fixes were tried.", options: [{ label: "Try again", consequence: "Opens a new task." }, { label: "Park it", consequence: "It waits for you." }, { label: "Drop it", consequence: "Closes it." }], askedAt: at - 300_000 },
  ],
  agents: [
    { id: "ada", doing: "", lastSeenAt: at - 60_000, revoked: false },
    { id: "bob", doing: "task_menu", lastSeenAt: at - 10_000, revoked: false },
  ],
  events: [{ id: "ev_1", at: at - 9_000_000, repo: "shop", taskId: "task_menu", changeId: "", actor: "bob", text: "claimed this task", body: "" }],
};

const run = sync.mutators;
export const createServer = () =>
  createSyncServer(sync, {
    backend: memorySyncBackend({ seed }),
    mutators: {
      answer: (tx, input, context) => {
        if (tx.decisions.get(input.decisionId)?.status !== "open") throw reject("conflict", "This was already answered or withdrawn.");
        run.answer.run(tx, input, context);
      },
      openFile: (tx, { repo, path }) => {
        tx.files.put({ id: `${repo}:${path}`, repo, path, sha: "4f1c2d3e4a5b", content: `// ${path}`, note: "" });
      },
    },
  });
