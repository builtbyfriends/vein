import { test } from "doomed/test";
import { openChange } from "../test/person";

test("the guide starts with the first part", (t) => {
  openChange(t, "Delete old orders", "Guide");
  t.sees("01", "What goes away");
  t.sees("infra/purge.ts", "Chapter");
  t.seesNo("api/total.ts", "Chapter");
});

test("a word in the guide leads to its file", (t) => {
  openChange(t, "Delete old orders", "Guide");
  t.click("Fold infra/age.ts");
  t.click("seven years");
  t.sees("Fold infra/age.ts");
});

test("a part can be reviewed, and not reviewed again", (t) => {
  openChange(t, "Delete old orders", "Guide");
  t.click("Reviewed What goes away");
  t.flushSync();
  t.equal(t.server.reads!.length, 1);
  t.click("Reviewed What goes away");
  t.flushSync();
  t.equal(t.server.reads!.length, 0);
});

test("all of the guide can be cleared", (t) => {
  openChange(t, "Delete old orders", "Guide");
  t.click("Guide actions");
  t.click("Mark all as reviewed");
  t.flushSync();
  t.equal(t.server.reads!.length, 5);
  t.click("Guide actions");
  t.click("Clear reviewed");
  t.flushSync();
  t.equal(t.server.reads!.length, 0);
});

test("a change without a guide says so", (t) => {
  openChange(t, "Change the font", "Guide");
  t.sees("No guide yet");
});

test("a guide shows up when its agent writes it", (t) => {
  openChange(t, "Change the font", "Guide");
  t.server = { ...t.server, chapters: [{ id: "c1", changeId: "bnd_font", order: 0, title: "Rates", text: "One number.", files: ["api/tax.ts"] }] };
  t.pull();
  t.sees("One number.", "Chapter");
  t.sees("Fold api/tax.ts");
});
