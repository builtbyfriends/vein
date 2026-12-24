import { test } from "doomed/test";

test("answering a question with an option takes it out of the inbox", (t) => {
  t.sees("3 decisions for you");
  t.press("On top");
  t.sees("2 decisions for you");
  t.press("Where should the menu go?");
  t.sees("On top", "Your answer");
});

test("a question takes an answer in your own words", (t) => {
  t.type("Your own answer", "At the bottom");
  t.press("Send");
  t.sees("2 decisions for you");
  t.press("Where should the menu go?");
  t.sees("At the bottom", "Your answer");
});

test("an answer that the hub refuses comes back, and says why", (t) => {
  t.rejectNext("answer", "conflict", "This was already answered or withdrawn.");
  t.press("What should happen with “Add tax to the total”?");
  t.press("Drop it");
  t.sees("This was already answered or withdrawn.");
  t.sees("3 decisions for you");
});

test("a question leads to the change that it is about", (t) => {
  t.press("What should happen with “Add tax to the total”?");
  t.sees("export const rate = 0.2;", "Diff");
  t.press("Open the change");
  t.sees("expected 1998, got NaN");
  t.press("Diff");
  t.sees("Fold api/tax.ts");
  t.press("Answer in the inbox");
  t.sees("3 decisions for you");
});

test("a new task is there for agents to claim", (t) => {
  t.press("Tasks");
  t.press("New task");
  t.type("Title", "Sell gift cards");
  t.type("Details", "From 10 to 100.");
  t.press("Open task");
  t.sees("Sell gift cards", "Task list");
  t.press("Sell gift cards");
  t.sees("From 10 to 100.");
  t.type("Comment", "No expiry date");
  t.press("Add comment");
  t.sees("No expiry date", "Task history");
  t.press("Close task");
  t.sees("Closed");
  t.press("Reopen task");
  t.sees("Open");
});

test("a parked change can go back to agents", (t) => {
  t.press("Reviews");
  t.press("Change the font");
  t.press("Send back to be fixed");
  t.sees("Taken out", "Facts");
});

test("files open from folders and from search", (t) => {
  t.press("Code");
  t.sees("Shop", "File contents");
  t.press("api/");
  t.press("api/cart.ts");
  t.sees("// api/cart.ts", "File contents");
  t.type("Find a file", "html");
  t.press("web/cart.html");
  t.sees("// web/cart.html", "File contents");
});

test("revoking a key asks first, and frees the agent's task", (t) => {
  t.press("Agents");
  t.press("Revoke key", { in: "bob" });
  t.sees("its tasks open up again");
  t.press("Revoke bob");
  t.seesNo("bob", "Agent list");
  t.press("Tasks");
  t.sees("Add a menu", "Task list");
});

test("a change that can't be undone merges from its own page", (t) => {
  t.press("Reviews");
  t.press("Delete old orders");
  t.sees("The law asks for");
  t.press("Squash & merge");
  t.sees("Ready to merge", "Facts");
  t.seesNo("Squash & merge");
});

test("the guide goes through a change part by part, and remembers what was read", (t) => {
  t.press("Reviews");
  t.press("Delete old orders");
  t.press("Guide");
  t.sees("What goes away", "Chapter");
  t.press("Reviewed What goes away");
  t.press("Guide actions");
  t.press("Mark all as reviewed");
  t.press("Diff");
  t.press("View settings");
  t.press("Hide reviewed");
  t.seesNo("Fold infra/age.ts");
  t.sees("purge.test.ts");
});

test("people answer what an agent found, at the line that it is about", (t) => {
  t.press("Reviews");
  t.press("Delete old orders");
  t.press("Diff");
  t.sees("Leap years have 366 days.", "It deletes too much");
  t.type("Reply to It deletes too much", "Two days are fine.");
  t.press("Send", { in: "It deletes too much" });
  t.sees("Two days are fine.", "It deletes too much");
  t.press("Comments");
  t.seesNo("Fold infra/age.ts");
  t.press("Files with comments");
  t.sees("infra/age.ts", "Changed files");
});

test("the diff shows single commits, folds what didn't change, and lists what tests check", (t) => {
  t.press("Reviews");
  t.press("Delete old orders");
  t.press("Diff");
  t.sees("keeps orders from last year", "Changed files");
  t.sees("4 unchanged lines");
  t.press("16 unchanged lines");
  t.seesNo("16 unchanged lines");
  t.press("Commits");
  t.press("Count tax");
  t.seesNo("Fold infra/purge.ts");
  t.sees("total.ts", "Changed files");
});

test("an agent gets what someone asks it about a change", (t) => {
  t.press("Reviews");
  t.press("Delete old orders");
  t.press("Agent");
  t.type("Ask the agent", "Why seven years?");
  t.press("Ask");
  t.sees("Why seven years?", "Messages");
});

test("a change gets a task, and shows it", (t) => {
  t.press("Reviews");
  t.press("Delete old orders");
  t.press("Create a task");
  t.press("Task: Delete old orders");
  t.sees("Delete old orders", "Task");
  t.press("Recent pages");
  t.sees("Task: Delete old orders", "Recent pages");
});

test("a change can get another task, and lose it", (t) => {
  t.press("Reviews");
  t.press("Delete old orders");
  t.press("Link a task");
  t.press("Search for products");
  t.press("Link a task");
  t.press("Unlink the task");
  t.sees("No task");
});

test("a card that someone opened closes when all is marked as reviewed", (t) => {
  t.press("Reviews");
  t.press("Delete old orders");
  t.press("Diff");
  t.press("Reviewed api/total.ts");
  t.press("Open api/total.ts");
  t.press("Guide");
  t.press("Guide actions");
  t.press("Mark all as reviewed");
  t.press("Diff");
  t.seesNo("Fold api/total.ts");
});

test("recent pages go back past the tabs of a change", (t) => {
  t.press("Agents");
  t.press("Tasks");
  t.press("Reviews");
  for (const title of ["Delete old orders", "Change the font", "Add tax to the total"]) {
    for (const press of ["Reviews", title, "Guide", "Diff"]) t.press(press);
  }
  t.press("Recent pages");
  for (const page of ["Inbox", "Agents", "Delete old orders"]) t.sees(page, "Recent pages");
});
