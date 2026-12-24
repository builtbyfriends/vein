import { test, type AppTest } from "doomed/test";
import { openChange, write } from "../test/person";

const setting = (t: AppTest, name: string) => {
  t.click("View settings");
  t.click(name);
  t.click("View settings");
};

test("files are grouped by what they are for", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.sees("Implementation", "File list");
  t.sees("Tests", "File list");
});

test("folders in the file list fold", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.sees("total.ts", "File list");
  t.click("api/");
  t.seesNo("total.ts", "File list");
});

test("the file list can be flat, without groups", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("View settings");
  t.click("Flat");
  t.click("None");
  t.sees("All files", "File list");
  t.seesNo("Implementation", "File list");
});

test("a filter finds files by their name", (t) => {
  openChange(t, "Delete old orders", "Diff");
  write(t, "Filter files", "AGE");
  t.sees("age.ts", "File list");
  t.seesNo("total.ts", "File list");
  write(t, "Filter files", "nothing");
  t.sees("No files match", "File list");
});

test("the file list hides", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("Files");
  t.seesNo("Filter files");
  t.click("Files");
  t.sees("Filter files");
});

test("a file folds and opens", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("Fold infra/age.ts");
  t.seesNo("How old something is");
  t.click("Open infra/age.ts");
  t.sees("How old something is");
});

test("a reviewed file folds, and opens when it isn't any more", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("Reviewed infra/age.ts");
  t.sees("Open infra/age.ts");
  t.click("Reviewed infra/age.ts");
  t.sees("Fold infra/age.ts");
});

test("what was reviewed is reviewed in every window", (t) => {
  const other = t.client();
  openChange(other, "Delete old orders", "Diff");
  other.click("Reviewed infra/age.ts");
  other.flushSync();
  t.pull();
  openChange(t, "Delete old orders", "Diff");
  t.sees("Open infra/age.ts");
});

test("a file's menu copies its path and its lines", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("Actions for infra/age.ts");
  t.click("Copy path");
  t.click("Actions for infra/age.ts");
  t.click("Copy file");
  t.equal(t.clipboard, ["infra/age.ts", "// How old something is.\nexport const years = (many: number) => many * 365;"]);
});

test("a file's menu folds it", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("Actions for infra/age.ts");
  t.click("Fold");
  t.sees("Open infra/age.ts");
});

test("a test file can show its code", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.sees("keeps orders from last year", "Tests in infra/purge.test.ts");
  t.click("Actions for infra/purge.test.ts");
  t.click("Show the test code");
  t.sees('test("keeps orders from last year"', "infra/purge.test.ts");
});

test("pressing a test goes to its line", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("keeps orders from last year");
  t.sees("Line 1", "infra/purge.test.ts");
});

test("test files can always show their code", (t) => {
  openChange(t, "Delete old orders", "Diff");
  setting(t, "Source");
  t.sees('test("keeps orders from last year"', "infra/purge.test.ts");
});

test("two commits together show what both change", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("Commits");
  t.click("Count tax");
  t.click("Delete them");
  t.sees("Fold infra/purge.ts");
  t.sees("Fold api/total.ts");
});

test("all commits come back", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("Commits");
  t.click("Count tax");
  t.seesNo("Fold infra/purge.ts");
  t.click("All commits");
  t.sees("Fold infra/purge.ts");
});

test("commits can start with the oldest one", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("Commits");
  t.click("Oldest first");
  const list = t.screen("Commit list");
  t.equal(list.indexOf("Delete them") < list.indexOf("Count tax"), true);
});

test("a finding says how bad it is, who found it, and where", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.sees("P1", "It deletes too much");
  t.sees("bob", "It deletes too much");
  t.sees("Line 2", "It deletes too much");
});

test("a finding collapses to its title", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("Collapse It deletes too much");
  t.seesNo("Leap years have 366 days.");
  t.click("thread-finding_1");
  t.sees("Leap years have 366 days.");
});

test("a finding that an agent resolves folds", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.server = { ...t.server, findings: t.server.findings!.map((one) => ({ ...one, resolved: true })) };
  t.pull();
  t.seesNo("Leap years have 366 days.");
});

test("a comment starts on any line", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.do("review.draft", { id: "infra/age.ts:2", text: "" });
  write(t, "Comment on line 2", "What about leap years?");
  t.key("Enter");
  t.sees("What about leap years?", "infra/age.ts");
});

test("a new comment can be canceled", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.do("review.draft", { id: "infra/age.ts:2", text: "" });
  t.sees("Comment on line 2");
  t.click("thread-infra/age.ts:2");
  t.seesNo("Comment on line 2");
});

test("a reply that the hub refuses says why", (t) => {
  t.rejectNext("note", "forbidden", "This change is closed.");
  openChange(t, "Delete old orders", "Diff");
  write(t, "Reply to It deletes too much", "Fine.");
  t.key("Enter");
  t.flushSync();
  t.sees("This change is closed.");
});

test("the way to a definition leads back", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.do("review.goTo", { path: "infra/age.ts", line: 2, from: "infra/purge.ts", fromLine: 2 });
  t.click("Back to infra/purge.ts, line 2");
  t.seesNo("Back to infra/purge.ts, line 2");
});

test("the counts of changed lines can hide", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.sees("+2", "infra/age.ts");
  setting(t, "Show changed lines per file");
  t.seesNo("+2", "infra/age.ts");
});

test("how someone reads diffs stays after the app restarts", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("View settings");
  t.click("Split");
  t.click("Wrap lines");
  t.relaunch();
  t.equal([t.engine.state.review!.split, t.engine.state.review!.wrap], [true, true]);
});

test("removed lines hide between the others until someone opens them", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.seesNo("-   return 1;");
  t.click("Show: Removed return 1;");
  t.sees("-   return 1;");
  t.click("Hide: Removed return 1;");
  t.seesNo("-   return 1;");
});

test("an edited line shows once, and what it was over it", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.do("review.show", { panel: "edit:api/total.ts:26" });
  t.sees("Rounds down", "What changed in this line");
  t.sees("Rounds up", "What changed in this line");
  t.key("Escape");
  t.seesNo("What changed in this line");
});

test("both sides can show beside each other", (t) => {
  openChange(t, "Delete old orders", "Diff");
  setting(t, "Split");
  t.sees("-   return 1;");
  t.seesNo("Show: Removed return 1;");
});
