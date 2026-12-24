import { test } from "doomed/test";
import { write } from "../test/person";

const change = (t: { server: Record<string, Record<string, any>[]>; pull: () => void }, fields: Record<string, unknown>) => {
  t.server = { ...t.server, repos: t.server.repos!.map((repo) => ({ ...repo, ...fields })) };
  t.pull();
};

test("a repository opens on its readme", (t) => {
  t.click("Code");
  t.sees("Shop", "File contents");
  t.sees("The online shop");
});

test("a folder leads back up", (t) => {
  t.click("Code");
  t.click("api/");
  t.seesNo("web/", "Files");
  t.click("Up");
  t.sees("web/", "Files");
});

test("a search without results says so", (t) => {
  t.click("Code");
  write(t, "Find a file", "nothing");
  t.sees("No file has that name.");
});

test("a search finds files in every folder", (t) => {
  t.click("Code");
  write(t, "Find a file", "CART");
  t.sees("api/cart.ts", "Files");
  t.sees("web/cart.html", "Files");
});

test("a repository says how its checks are doing", (t) => {
  t.click("Code");
  t.sees("api: checking 1", "Domains");
});

test("the clone address can be copied", (t) => {
  t.click("Code");
  t.click("Copy clone address");
  t.equal(t.clipboard, ["http://127.0.0.1:4300/r/shop.git"]);
});

test("a repository that the hub can't read says why", (t) => {
  t.click("Code");
  change(t, { problem: "There is no branch main." });
  t.sees("There is no branch main.");
});

test("a server that is down doesn't stop anyone from reading", (t) => {
  t.click("Code");
  change(t, { engineOnline: false });
  t.sees("Nothing can land here now");
  t.sees("Shop", "File contents");
});

test("a list of files that is cut short says how many it leaves out", (t) => {
  t.click("Code");
  t.server = { ...t.server, trees: t.server.trees!.map((tree) => ({ ...tree, more: 12 })) };
  t.pull();
  t.sees("This list leaves out 12 files.");
});

test("a repository that isn't here says so", (t) => {
  t.do("router.push", { path: "/code/gone" });
  t.sees("This repository isn't here");
});

test("agents say what they are doing", (t) => {
  t.click("Agents");
  t.sees("Add a menu", "bob");
  t.sees("Idle", "ada");
  t.sees("2 agents");
});

test("an agent's task opens from the agent", (t) => {
  t.click("Agents");
  t.click("Add a menu");
  t.sees("On every page.");
});

test("keeping a key changes nothing", (t) => {
  t.click("Agents");
  t.click("revoke-bob");
  t.click("Keep");
  t.sees("bob", "Agent list");
  t.flushSync();
  t.equal(t.pushed, []);
});

test("a key that can't be revoked says why", (t) => {
  t.rejectNext("revokeAgent", "conflict", "The hub is busy.");
  t.click("Agents");
  t.click("revoke-bob");
  t.click("Revoke bob");
  t.flushSync();
  t.sees("The hub is busy.");
  t.sees("bob", "Agent list");
});

test("what the last agent leaves is a page that says how to add one", (t) => {
  t.click("Agents");
  for (const name of ["ada", "bob"]) {
    t.click(`revoke-${name}`);
    t.click(`Revoke ${name}`);
  }
  t.sees("No agents yet");
  t.sees("bun run hub agent add NAME");
});
