import { test, type AppTest } from "doomed/test";
import { openChange, write } from "../test/person";

/** Changes rows on the server, and lets the app hear about it. */
const change = (t: AppTest, table: string, fields: Record<string, unknown>, id?: string) => {
  t.server = { ...t.server, [table]: t.server[table]!.map((row) => (!id || row.id === id ? { ...row, ...fields } : row)) };
  t.pull();
};

test("nothing says that it went wrong until it does", (t) => {
  for (const page of ["Inbox", "Tasks", "Agents", "Code", "Reviews", "Delete old orders"]) {
    t.click(page);
    for (const banner of ["didn't go through", "wasn't saved", "Nothing can land", "Not the same as upstream"]) t.seesNo(banner);
  }
});

test("without tasks, the page says how to start", (t) => {
  t.server = { ...t.server, tasks: [] };
  const window = t.client();
  window.click("Tasks");
  window.sees("No tasks yet");
  window.click("New task");
  window.seesNo("No tasks yet");
});

test("a list with tasks doesn't say that it is empty", (t) => {
  t.click("Tasks");
  t.seesNo("No tasks yet");
});

test("a change whose checks all pass says so", (t) => {
  change(t, "checks", { exitCode: 0 });
  openChange(t, "Add tax to the total");
  t.sees("Passed", "Facts");
  t.seesNo("failed", "Facts");
});

test("every check that fails counts", (t) => {
  change(t, "checks", { exitCode: 2 });
  openChange(t, "Add tax to the total");
  t.sees("2 failed", "Facts");
});

test("a change that is behind trunk says so", (t) => {
  change(t, "changes", { diverged: true }, "ask_purge");
  openChange(t, "Delete old orders");
  t.sees("Behind", "Facts");
});

test("a change that agents work on has nothing for a person to press", (t) => {
  change(t, "changes", { state: "quarantined" }, "bnd_font");
  openChange(t, "Change the font");
  for (const button of ["Squash & merge", "Send back to be fixed", "Drop it", "Answer in the inbox"]) t.seesNo(`[${button}]`, "Change the font");
});

test("the menu of a change only has what someone can do with it", (t) => {
  openChange(t, "Change the font");
  t.click("menu-more");
  t.sees("Send back to be fixed", "Change actions");
  t.sees("Drop it", "Change actions");
  t.seesNo("Squash & merge", "Change actions");
  t.key("Escape");
  openChange(t, "Delete old orders");
  t.click("menu-more");
  t.sees("Squash & merge", "Change actions");
  t.sees("Close", "Change actions");
  t.seesNo("Send back to be fixed", "Change actions");
});

test("an escalated change can't be approved from a read-only repository", (t) => {
  change(t, "repos", { readOnly: true });
  openChange(t, "Add tax to the total");
  t.seesNo("[Answer in the inbox]");
});

test("a repository that isn't the same as upstream says why", (t) => {
  change(t, "repos", { upstream: "Trunk is 3 commits ahead." });
  t.click("Code");
  t.sees("Trunk is 3 commits ahead.");
});

test("a change without a diff says so", (t) => {
  change(t, "changes", { diff: "" }, "ask_purge");
  openChange(t, "Delete old orders", "Diff");
  t.sees("The hub has no diff for this change.");
});

test("spaces around a filter don't matter", (t) => {
  openChange(t, "Delete old orders", "Diff");
  write(t, "Filter files", " age ");
  t.sees("age.ts", "File list");
});

test("only a test file can switch between its tests and its code", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("more:infra/age.ts");
  t.sees("Copy path", "Actions for infra/age.ts");
  t.seesNo("Show the test code");
});

test("the guide leads from its summary to the first finding", (t) => {
  openChange(t, "Delete old orders", "Guide");
  t.click("Agents: 1 open");
  t.sees("Leap years have 366 days.", "infra/purge.ts");
});

test("the filter of the review list shows which repository it is on", (t) => {
  t.click("Reviews");
  t.click("Show one repository");
  t.click("shop");
  t.click("Show one repository");
  t.click("All repositories");
  t.sees("Delete old orders", "Change list");
});
