import { test } from "doomed/test";
import { openChange, write } from "../test/person";

test("answering a question with an option takes it out of the inbox", (t) => {
  t.click("Inbox");
  t.sees("3 decisions for you");
  t.click("On top");
  t.sees("2 decisions for you");
  t.click("Where should the menu go?");
  t.sees("On top", "Your answer");
});

test("a question takes an answer in your own words", (t) => {
  t.click("Inbox");
  write(t, "Your own answer", "At the bottom");
  t.click("Send");
  t.sees("2 decisions for you");
  t.click("Where should the menu go?");
  t.sees("At the bottom", "Your answer");
});

test("an answer that the hub refuses comes back, and says why", (t) => {
  t.click("Inbox");
  t.rejectNext("answer", "conflict", "This was already answered or withdrawn.");
  t.click("What should happen with “Add tax to the total”?");
  t.click("Drop it");
  t.flushSync();
  t.sees("This was already answered or withdrawn.");
  t.sees("3 decisions for you");
});

test("a question leads to the change that it is about", (t) => {
  t.click("Inbox");
  t.click("What should happen with “Add tax to the total”?");
  t.sees("export const rate = 0.2;", "Diff");
  t.click("Open the change");
  t.sees("expected 1998, got NaN");
  t.click("Diff");
  t.sees("Fold api/tax.ts");
  t.click("Answer in the inbox");
  t.sees("3 decisions for you");
});

test("a new task is there for agents to claim", (t) => {
  t.click("Tasks");
  t.click("New task");
  write(t, "Title", "Sell gift cards");
  write(t, "Details", "From 10 to 100.");
  t.click("Open task");
  t.sees("Sell gift cards", "Task list");
  t.click("Sell gift cards");
  t.sees("From 10 to 100.");
  write(t, "Comment", "No expiry date");
  t.click("Add comment");
  t.sees("No expiry date", "Task history");
  t.click("Close task");
  t.sees("Closed");
  t.click("Reopen task");
  t.sees("Open");
});

test("a parked change can go back to agents", (t) => {
  openChange(t, "Change the font");
  t.click("Send back to be fixed");
  t.sees("Taken out", "Facts");
});

test("files open from folders and from search", (t) => {
  t.click("Code");
  t.sees("Shop", "File contents");
  t.click("api/");
  t.click("api/cart.ts");
  t.flushSync();
  t.sees("// api/cart.ts", "File contents");
  write(t, "Find a file", "html");
  t.click("web/cart.html");
  t.flushSync();
  t.sees("// web/cart.html", "File contents");
});

test("revoking a key asks first, and frees the agent's task", (t) => {
  t.click("Agents");
  t.click("revoke-bob");
  t.sees("its tasks open up again");
  t.click("Revoke bob");
  t.seesNo("bob", "Agent list");
  t.click("Tasks");
  t.sees("Add a menu", "Task list");
});

test("a change that can't be undone merges from its own page", (t) => {
  openChange(t, "Delete old orders");
  t.sees("The law asks for");
  t.click("Squash & merge");
  t.sees("Ready to merge", "Facts");
  t.seesNo("Squash & merge");
});

test("the guide goes through a change part by part, and remembers what was read", (t) => {
  openChange(t, "Delete old orders", "Guide");
  t.sees("What goes away", "Chapter");
  t.click("Reviewed What goes away");
  t.click("Guide actions");
  t.click("Mark all as reviewed");
  t.click("Diff");
  t.click("View settings");
  t.click("Hide reviewed");
  t.seesNo("Fold infra/age.ts");
  t.sees("purge.test.ts");
});

test("people answer what an agent found, at the line that it is about", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.sees("Leap years have 366 days.", "It deletes too much");
  write(t, "Reply to It deletes too much", "Two days are fine.");
  t.key("Enter");
  t.sees("Two days are fine.", "It deletes too much");
  t.click("Comments");
  t.seesNo("Fold infra/age.ts");
  t.click("Files with comments");
  t.sees("infra/age.ts", "Changed files");
});

test("the diff shows single commits, folds what didn't change, and lists what tests check", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.sees("keeps orders from last year", "Changed files");
  t.sees("4 unchanged lines");
  t.click("16 unchanged lines");
  t.seesNo("16 unchanged lines");
  t.click("Commits");
  t.click("Count tax");
  t.seesNo("Fold infra/purge.ts");
  t.sees("total.ts", "Changed files");
});

test("an agent gets what someone asks it about a change", (t) => {
  openChange(t, "Delete old orders");
  t.click("Agent");
  write(t, "Ask the agent", "Why seven years?");
  t.click("Ask");
  t.sees("Why seven years?", "Messages");
});

test("a change gets a task, and shows it", (t) => {
  openChange(t, "Delete old orders");
  t.click("Create a task");
  t.click("Task: Delete old orders");
  t.sees("Delete old orders", "Task");
  t.click("Recent pages");
  t.sees("Task: Delete old orders", "Recent pages");
});

test("a change can get another task, and lose it", (t) => {
  openChange(t, "Delete old orders");
  t.click("Link a task");
  t.click("Search for products");
  t.click("Link a task");
  t.click("Unlink the task");
  t.sees("No task");
});

test("a card that someone opened closes when all is marked as reviewed", (t) => {
  openChange(t, "Delete old orders", "Diff");
  t.click("Reviewed api/total.ts");
  t.click("Open api/total.ts");
  t.click("Guide");
  t.click("Guide actions");
  t.click("Mark all as reviewed");
  t.click("Diff");
  t.seesNo("Fold api/total.ts");
});

test("recent pages go back past the tabs of a change", (t) => {
  t.click("Agents");
  t.click("Tasks");
  for (const title of ["Delete old orders", "Change the font", "Add tax to the total"]) {
    openChange(t, title);
    for (const page of ["Guide", "Diff"]) t.click(page);
  }
  t.click("Recent pages");
  for (const page of ["Timeline", "Agents", "Delete old orders"]) t.sees(page, "Recent pages");
});
