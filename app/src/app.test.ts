import { test } from "doomed/test";

test("answering a question with an option takes it out of the inbox", (t) => {
  t.sees("2 decisions for you");
  t.press("On top");
  t.sees("1 decision for you");
  t.press("Where should the menu go?");
  t.sees("On top", "Your answer");
});

test("a question takes an answer in your own words", (t) => {
  t.type("Your own answer", "At the bottom");
  t.press("Send");
  t.sees("1 decision for you");
  t.press("Where should the menu go?");
  t.sees("At the bottom", "Your answer");
});

test("an answer that the hub refuses comes back, and says why", (t) => {
  t.rejectNext("answer", "conflict", "This was already answered or withdrawn.");
  t.press("What should happen with “Add tax to the total”?");
  t.press("Drop it");
  t.sees("This was already answered or withdrawn.");
  t.sees("2 decisions for you");
});

test("a question leads to the change that it is about", (t) => {
  t.press("What should happen with “Add tax to the total”?");
  t.sees("export const rate = 0.2;", "Diff");
  t.press("Open the change");
  t.sees("expected 1998, got NaN");
  t.sees("export const rate = 0.2;", "Diff");
  t.press("Answer in the inbox");
  t.sees("2 decisions for you");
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
  t.press("Changes");
  t.sees("Change the font", "Parked");
  t.press("Change the font");
  t.press("Send back to be fixed");
  t.sees("Taken out");
});

test("files open from folders and from search", (t) => {
  t.press("shop");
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
