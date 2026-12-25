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

/** Lines 5 to 34 of a file, where one was replaced and one was edited. */
const long = Array.from({ length: 30 }, (_, index) => (index === 19 ? "-  return 1;\n+  return tax(total);" : index === 21 ? "-  // Rounds down to whole cents\n+  // Rounds up to whole cents" : ` // Line ${index + 5}`)).join("\n");
const purge = `diff --git a/infra/purge.ts b/infra/purge.ts
new file mode 100644
--- /dev/null
+++ b/infra/purge.ts
@@ -0,0 +1,3 @@
+import { years } from "./age";
+export const purge = () => years(7);
+export const undo = false;
diff --git a/infra/age.ts b/infra/age.ts
new file mode 100644
--- /dev/null
+++ b/infra/age.ts
@@ -0,0 +1,2 @@
+// How old something is.
+export const years = (many: number) => many * 365;
diff --git a/infra/purge.test.ts b/infra/purge.test.ts
new file mode 100644
--- /dev/null
+++ b/infra/purge.test.ts
@@ -0,0 +1,1 @@
+test("keeps orders from last year", () => {});`;
const total = `diff --git a/api/total.ts b/api/total.ts
--- a/api/total.ts
+++ b/api/total.ts
@@ -5,30 +5,30 @@
${long}`;

const change = { repo: "shop", domain: "api", body: "", author: "Zack", taskId: "", irreversible: false, entangled: false, diverged: false, attempts: 0, maxAttempts: 3, added: 2, removed: 0, files: 1, diff, transcript: "user: add tax" };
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
    { ...change, id: "ask_purge", title: "Delete old orders", body: "## Why\nThe law asks for `purge`.", state: "proposed", domain: "infra", agent: "ada", commitSha: "d1b2c3d4e5f6", irreversible: true, added: 8, removed: 2, files: 4, diff: `${purge}\n${total}`, landedAt: at - 200_000 },
    { ...change, id: "branch_shop_gifts", title: "Sell gift cards", state: "branch", domain: "", agent: "cleo", commitSha: "e1b2c3d4e5f6", branch: "gifts", startedAt: at - 5_000_000, landedAt: at - 500_000 },
    { ...change, id: "git_shop_photos", title: "Load photos faster", state: "merged", domain: "", agent: "dev", commitSha: "f1b2c3d4e5f6", branch: "photos", startedAt: at - 14_000_000, landedAt: at - 12_000_000 },
  ],
  commits: [
    { id: "gifts:0", changeId: "branch_shop_gifts", order: 0, sha: "e0b2c3d4e5f6", title: "Sell gift cards", at: at - 5_000_000, diff },
    { id: "gifts:1", changeId: "branch_shop_gifts", order: 1, sha: "e1b2c3d4e5f6", title: "Print the code", at: at - 500_000, diff },
    { id: "photos:0", changeId: "git_shop_photos", order: 0, sha: "f0b2c3d4e5f6", title: "Keep small photos", at: at - 14_000_000, diff },
    { id: "photos:1", changeId: "git_shop_photos", order: 1, sha: "f1b2c3d4e5f6", title: "Wait for the large ones", at: at - 13_000_000, diff },
    { id: "ask_purge:0", changeId: "ask_purge", order: 0, sha: "c0b2c3d4e5f6", title: "Delete them", at: at - 400_000, diff: purge },
    { id: "ask_purge:1", changeId: "ask_purge", order: 1, sha: "d1b2c3d4e5f6", title: "Count tax", at: at - 300_000, diff: total },
  ],
  chapters: [
    { id: "chapter_1", changeId: "ask_purge", order: 0, title: "What goes away", text: "Orders after [[seven years|infra/age.ts]].", files: ["infra/purge.ts", "infra/age.ts"] },
    { id: "chapter_2", changeId: "ask_purge", order: 1, title: "What stays", text: "The total.", files: ["api/total.ts"] },
  ],
  findings: [
    { id: "finding_1", changeId: "ask_purge", by: "bob", at: at - 100_000, path: "infra/purge.ts", start: 2, line: 2, priority: "P1", title: "It deletes too much", body: "Leap years have 366 days.", resolved: false },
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
    { ...decision, id: "ask_purge", kind: "approval", repo: "shop", agent: "ada", changeId: "ask_purge", question: "Land “Delete old orders”?", context: "Vein can't undo this one.", options: [{ label: "Let it land", consequence: "It lands." }, { label: "Don't land it", consequence: "It doesn't." }], askedAt: at - 200_000 },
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
