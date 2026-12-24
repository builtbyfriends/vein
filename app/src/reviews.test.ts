import { test } from "doomed/test";
import { openChange } from "../test/person";

test("reviews are grouped by what has to happen", (t) => {
  t.click("Reviews");
  t.sees("Add tax to the total", "Needs you");
  t.sees("Delete old orders", "Open");
  t.sees("Change the font", "Open");
});

test("merged changes stay out of the way until someone wants them", (t) => {
  t.click("Reviews");
  t.seesNo("Add a menu", "Merged");
  t.click("Merged (1)");
  t.sees("Add a menu", "Merged");
});

test("the list can show only what waits for a review", (t) => {
  t.click("Reviews");
  t.click("Merged (1)");
  t.click("To review");
  t.sees("Delete old orders", "Change list");
  t.seesNo("Add a menu", "Reviews");
});

test("a section of the list folds", (t) => {
  t.click("Reviews");
  t.click("Open (2)");
  t.seesNo("Change the font", "Change list");
});

test("the list can show one repository", (t) => {
  t.click("Reviews");
  t.click("Show one repository");
  t.click("shop");
  t.sees("shop", "Reviews");
  t.sees("Delete old orders", "Change list");
});

test("the list hides to leave room for the code", (t) => {
  openChange(t, "Delete old orders");
  t.click("Full width");
  t.seesNo("Change the font");
  t.click("Show the list");
  t.sees("Change the font", "Change list");
});

test("back and forward go through the pages", (t) => {
  t.click("Tasks");
  t.click("Agents");
  t.click("Back");
  t.sees("Add a menu", "Task list");
  t.click("Forward");
  t.sees("bob", "Agent list");
});

test("changes that wait have a tab, and it opens them", (t) => {
  t.click("Tab: Delete old orders");
  t.sees("The law asks for");
  t.click("Tab: Add tax to the total");
  t.sees("end-to-end failed");
});

test("a change that merged loses its tab once someone leaves it", (t) => {
  t.click("Reviews");
  t.click("Merged (1)");
  t.click("Add a menu");
  t.sees("Add a menu", "Open changes");
  t.click("Agents");
  t.seesNo("Add a menu", "Open changes");
});

test("an address that isn't here says so", (t) => {
  t.do("router.push", { path: "/changes/gone" });
  t.sees("This change isn't here");
});

test("the overview says how a change stands", (t) => {
  openChange(t, "Delete old orders");
  t.sees("Waits for you", "Facts");
  t.sees("1 open", "Facts");
  t.sees("Up to date", "Facts");
});

test("the overview shows why a check failed", (t) => {
  openChange(t, "Add tax to the total");
  t.sees("expected 1998, got NaN", "end-to-end output");
  t.sees("1 failed", "Facts");
});

test("the overview opens a file in the diff", (t) => {
  openChange(t, "Delete old orders");
  t.click("Implementation");
  t.click("infra/age.ts");
  t.sees("Fold infra/age.ts");
});

test("the conversation behind a change is folded", (t) => {
  openChange(t, "Delete old orders");
  t.seesNo("user: add tax");
  t.click("The conversation behind it");
  t.sees("user: add tax", "Conversation");
});

test("closing a change doesn't merge it", (t) => {
  openChange(t, "Delete old orders");
  t.click("More");
  t.click("Close");
  t.sees("Refused", "Facts");
  t.seesNo("Squash & merge");
});

test("a merge that the hub refuses comes back, and says why", (t) => {
  t.rejectNext("answer", "conflict", "Trunk moved.");
  openChange(t, "Delete old orders");
  t.click("Squash & merge");
  t.flushSync();
  t.sees("Trunk moved.");
  t.sees("Squash & merge");
});

test("the hub adds what happened to a change to its history", (t) => {
  openChange(t, "Change the font");
  t.click("Send back to be fixed");
  t.click("History");
  t.sees("sent this change back to be fixed", "Change history");
});

test("a parked change can be dropped", (t) => {
  openChange(t, "Change the font");
  t.click("Drop it");
  t.sees("Dropped", "Facts");
});

test("a favorite can be removed again", (t) => {
  openChange(t, "Delete old orders");
  t.click("Favorite");
  t.sees("Remove from favorites");
  t.click("Remove from favorites");
  t.seesNo("Remove from favorites");
});

test("a change can be copied in four ways", (t) => {
  openChange(t, "Delete old orders");
  for (const what of ["Copy link", "Copy clone command", "Copy commit", "Copy title"]) {
    t.click("Copy from shop");
    t.click(what);
  }
  t.equal(t.clipboard, ["http://127.0.0.1:4300/changes/ask_purge", "git clone http://127.0.0.1:4300/r/shop.git", "d1b2c3d4e5f6", "Delete old orders"]);
});

test("a menu closes when its button is pressed again", (t) => {
  openChange(t, "Delete old orders");
  t.click("More");
  t.sees("Copy link", "Change actions");
  t.click("More");
  t.seesNo("Copy link");
});

test("a change that needs a person leads to the question about it", (t) => {
  openChange(t, "Add tax to the total");
  t.click("Answer in the inbox");
  t.sees("3 decisions for you");
});

test("a repository that can only be read has nothing to press", (t) => {
  t.server = { ...t.server, repos: t.server.repos!.map((repo) => ({ ...repo, readOnly: true })) };
  t.pull();
  openChange(t, "Delete old orders");
  t.seesNo("Squash & merge");
});

test("messages to an agent wait for words", (t) => {
  openChange(t, "Delete old orders");
  t.click("Agent");
  t.sees("ada reads what you write here with the change", "Messages");
  t.disabled("Ask");
});

test("an agent's answer shows up in the chat", (t) => {
  openChange(t, "Delete old orders");
  t.click("Agent");
  t.server = { ...t.server, notes: [{ id: "n1", changeId: "ask_purge", by: "ada", at: 1_798_000_000_000, path: "", line: 0, findingId: "", text: "The law says seven." }] };
  t.pull();
  t.sees("The law says seven.", "Messages");
});
