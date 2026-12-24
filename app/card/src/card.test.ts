import { test, type AppTest } from "doomed/test";
import { design } from "../../src/tokens";
import type { Card } from "./blocks";

const card: Card = {
  title: "Add tax to the total",
  detail: "shop · ada",
  look: { label: "Taken out", tone: "warning", shape: "ring" },
  link: "http://127.0.0.1:4300/changes/bnd_tax",
  blocks: [
    { kind: "text", text: "The central checks failed, so Vein took it off trunk." },
    {
      kind: "rows", title: "Checks", more: 0,
      items: [
        { title: "types", detail: "Run by ada", look: { label: "Passed", tone: "success", shape: "done" }, acts: [] },
        { title: "end-to-end", detail: "Run by Vein", look: { label: "Failed", tone: "danger", shape: "off" }, log: "expected 1998, got NaN", acts: [{ label: "Fix it", does: "say", what: "Fix end-to-end" }] },
      ],
    },
    { kind: "files", change: "bnd_tax", more: 2, items: [{ path: "api/tax.ts", added: 1, removed: 0, isNew: true, isGone: false }] },
  ],
  again: { name: "show_change", arguments: { change: "bnd_tax" } },
  live: true,
};
const question = (more: Partial<Extract<Card["blocks"][number], { kind: "question" }>> = {}): Card => ({
  ...card,
  title: "A question from bob",
  blocks: [{
    kind: "question", question: "Where should the menu go?", context: "Both fit.", recommended: 0, answer: "",
    options: ["On top", "On the left"].map((label) => ({ label, consequence: "", act: { label, does: "say" as const, what: `My answer: ${label}` } })),
    ...more,
  }],
});
const show = (t: AppTest, given: Card) => t.do("card.show", { json: JSON.stringify(given) });

test("before it has anything to show, it says so", (t) => t.sees("Loading…"));

test("a check that failed shows its log, and can go to the agent", (t) => {
  show(t, card);
  t.seesNo("got NaN");
  t.click("Log");
  t.sees("got NaN");
  t.click("Fix it");
  t.sees("Sending…");
  t.do("card.told", { what: "Fix end-to-end", how: "copied" });
  t.sees("Copied. Paste it into the chat.");
});

test("the code of a file loads once, when someone opens it", (t) => {
  show(t, card);
  t.click("api/tax.ts");
  t.sees("Loading…");
  t.do("card.code", { change: "bnd_tax", path: "api/tax.ts", diff: "diff --git a/api/tax.ts b/api/tax.ts\nnew file mode 100644\n--- /dev/null\n+++ b/api/tax.ts\n@@ -0,0 +1,1 @@\n+export const rate = 0.2;\n" });
  t.sees("export const rate = 0.2;");
  t.click("api/tax.ts");
  t.seesNo("export const rate");
  t.click("api/tax.ts");
  t.sees("export const rate");
  t.seesNo("Loading…");
});

test("code that is out of date goes away", (t) => {
  show(t, card);
  t.click("api/tax.ts");
  t.do("card.code", { change: "bnd_tax", path: "api/tax.ts", diff: "diff --git a/api/tax.ts b/api/tax.ts\n--- a/api/tax.ts\n+++ b/api/tax.ts\n@@ -1,1 +1,1 @@\n-old\n+new\n" });
  show(t, card);
  t.sees("+ new");
  t.seesNo("- old");
  t.click("Show: Removed old");
  t.sees("- old");
  show(t, { ...card, blocks: [{ kind: "files", change: "bnd_tax", more: 0, items: [{ path: "api/tax.ts", added: 5, removed: 0, isNew: true, isGone: false }] }] });
  t.seesNo("+ new");
});

test("someone can answer once, and sees the answer that counts", (t) => {
  show(t, question());
  t.click("On the left");
  t.do("card.told", { what: "My answer: On the left", how: "sent" });
  t.sees("In the chat");
  t.click("On top");
  t.seesNo("Sending…");
  show(t, question({ answer: "On the left" }));
  t.sees("On the left", "The answer");
});

test("what only Vein can decide has nothing to press", (t) => {
  show(t, question({ options: [{ label: "Let it land", consequence: "It lands." }] }));
  t.sees("Let it land");
  t.seesNo("[Let it land]");
});

const own: Card = {
  ...card,
  look: undefined,
  blocks: [
    { kind: "facts", items: [{ label: "Landed", value: "12" }, { label: "Taken out", value: "1", tone: "warning" }] },
    { kind: "table", columns: ["Repo", "Changes"], rows: [["shop", "9"], ["doomed", "3"]] },
    { kind: "bars", title: "Build time", items: [{ label: "Before", value: 90, says: "90 s" }, { label: "After", value: 0, says: "0 s" }] },
    { kind: "acts", items: [{ label: "Ship it", does: "say", what: "Ship it" }] },
  ],
};
test("a card that an agent put together shows all of its blocks", (t) => {
  show(t, own);
  for (const words of ["Taken out", "doomed", "90 s", "[Ship it]"]) t.sees(words);
});

for (const theme of ["light", "dark"]) {
  test(`nothing overlaps, gets cut off or is hard to read in ${theme} mode`, (t) => {
    for (const given of [card, question(), own]) {
      show(t, given);
      for (const width of [380, 720]) t.audit({ width, height: 900, design, isDark: theme === "dark" });
    }
  });
}
