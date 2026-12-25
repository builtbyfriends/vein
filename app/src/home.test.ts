import { test } from "doomed/test";
import { add, AT, merged, openChange } from "../test/person";

const TIMELINE = "Timeline";
const LINES = "Branch lines";

test("the app starts with the timeline, and what waits for someone is at its top", (t) => {
  t.sees("Waiting for you 3", "Home");
  t.sees("Review: Delete old orders", TIMELINE);
  t.sees("Answer: Where should the menu go?", TIMELINE);
});

test("the log says what started, what was pushed and what merged", (t) => {
  t.sees("Started: Sell gift cards", TIMELINE);
  t.sees("Pushed: Print the code", TIMELINE);
  t.sees("Merged: Load photos faster", TIMELINE);
});

test("something that waits opens for its review", (t) => {
  t.click("Review: Delete old orders");
  t.sees("The law asks for");
  t.sees("Squash & merge");
});

test("a question from an agent opens in the inbox", (t) => {
  t.click("Answer: Where should the menu go?");
  t.sees("3 decisions for you");
});

test("a push opens the branch that it is on", (t) => {
  t.click("Pushed: Print the code");
  t.sees("On a branch", "Facts");
});

test("a change that someone lets through still shows, and says so", (t) => {
  t.click("Review: Delete old orders");
  t.click("Squash & merge");
  t.click("Timeline");
  t.sees("Ready: Delete old orders", TIMELINE);
  t.seesNo("Review: Delete old orders", TIMELINE);
});

test("commits right after each other share a row", (t) => {
  add(t, "commits", [{ id: "gifts:2", changeId: "branch_shop_gifts", order: 2, sha: "e2", title: "Fold the receipt", at: AT - 450_000, diff: "" }]);
  t.sees("Pushed: Fold the receipt, and 1 more", TIMELINE);
  t.seesNo("Print the code", TIMELINE);
});

test("the timeline shows one repository, and starts with the one where something happened last", (t) => {
  add(t, "repos", [{ ...t.server.repos![0]!, id: "courier" }]);
  add(t, "changes", [merged("c1", "courier", "Offer lockers", 1)]);
  t.sees("Merged: Offer lockers", TIMELINE);
  t.sees("Nothing waits for you", "Home");
  t.click("Repository: courier");
  t.click("shop");
  t.sees("Started: Sell gift cards", TIMELINE);
  t.seesNo("Offer lockers", TIMELINE);
});

test("older rows come when someone asks for them", (t) => {
  add(t, "changes", Array.from({ length: 90 }, (_, index) => merged(`old${index}`, "shop", `Old ${index}`, 1000 + index)));
  t.seesNo("Merged: Old 89", TIMELINE);
  t.click("Show older (21)");
  t.sees("Merged: Old 89", TIMELINE);
  t.seesNo("Show older");
});

test("without repositories, it says how to start", (t) => {
  t.server = { ...t.server, repos: [], changes: [] };
  const window = t.client();
  window.sees("No repositories yet");
});

test("the page of a change has the branch lines beside it, and other pages don't", (t) => {
  t.seesNo("Pushed: Print the code", LINES);
  openChange(t, "Sell gift cards");
  t.sees("Pushed: Print the code", LINES);
  t.click("Merged: Load photos faster");
  t.sees("Merged", "Facts");
  t.click("Tasks");
  t.seesNo("Pushed: Print the code");
});

test("the branch lines can lose their names, and get them back", (t) => {
  openChange(t, "Sell gift cards");
  t.sees("Where should the menu go?", LINES);
  t.click("Only show lines");
  t.click("Pushed: Wait for the large ones, and 1 more");
  t.sees("Load photos faster", "Page");
  t.click("Show names");
  t.sees("Print the code", LINES);
});

test("the name over the branch lines leads back to the whole timeline", (t) => {
  openChange(t, "Sell gift cards");
  t.click("All of shop");
  t.sees("Waiting for you 3", "Home");
});

test("opening a change asks the hub for its code once", (t) => {
  t.server = { ...t.server, changes: t.server.changes!.map((row) => (row.id === "git_shop_photos" ? { ...row, unread: true, diff: "" } : row)) };
  t.pull();
  openChange(t, "Load photos faster");
  t.wait(1000);
  t.equal(t.pushed.filter((name) => name === "openChange").length, 1);
  t.click("Diff");
  t.sees("Opening…");
});
