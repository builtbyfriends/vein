import { test } from "doomed/test";
import { write } from "../test/person";

const MENU = "Where should the menu go?";
const TAX = "What should happen with “Add tax to the total”?";
const PURGE = "Land “Delete old orders”?";

test("the inbox starts with what waited the longest", (t) => {
  t.click("Inbox");
  t.sees("Both fit on a phone.", MENU);
});

test("the next question comes up after an answer", (t) => {
  t.click("Inbox");
  t.click("On the left");
  t.sees("3 of 3 automatic fixes were tried.", TAX);
});

test("answering everything leaves an empty inbox with the latest activity", (t) => {
  t.click("Inbox");
  t.click("On top");
  t.click("Park it");
  t.click("Don't land it");
  t.sees("Nothing needs you");
  t.sees("Answered", "Decision list");
});

test("a note goes along with an answer", (t) => {
  t.click("Inbox");
  t.click(TAX);
  write(t, "Note for the agent", "Round down.");
  t.click("Try again");
  t.click(TAX);
  t.sees("Try again", "Your answer");
  t.sees("Round down.", "Your answer");
});

test("notes stay with their own question", (t) => {
  t.click("Inbox");
  t.click(TAX);
  write(t, "Note for the agent", "Round down.");
  t.click(PURGE);
  t.seesNo("Round down.", PURGE);
  t.click("Don't land it");
  t.flushSync();
  t.equal(t.db.decisions.get("ask_purge").note, "");
});

test("only a question takes an answer without an option", (t) => {
  t.click("Inbox");
  t.click(PURGE);
  write(t, "Note for the agent", "Not now");
  t.key("Enter");
  t.sees("3 decisions for you");
});

test("an empty answer can't be sent", (t) => {
  t.click("Inbox");
  t.disabled("Send");
  write(t, "Your own answer", "   ");
  t.disabled("Send");
  t.key("Enter");
  t.sees("3 decisions for you");
});

test("pressing Enter sends an answer in your own words", (t) => {
  t.click("Inbox");
  write(t, "Your own answer", "At the bottom");
  t.key("Enter");
  t.click(MENU);
  t.sees("At the bottom", "Your answer");
});

test("an answered question can't be answered again", (t) => {
  t.click("Inbox");
  t.click("On top");
  t.click(MENU);
  t.seesNo("On the left", MENU);
  t.seesNo("Recommended", MENU);
});

test("a question leads to its task, and the task leads back", (t) => {
  t.click("Inbox");
  t.click("Open the task");
  t.sees("This task waits for your answer.");
  t.click("Answer in the inbox");
  t.sees("3 decisions for you");
});

test("approving a change in the inbox makes it ready to merge", (t) => {
  t.click("Inbox");
  t.click(PURGE);
  t.click("Let it land");
  t.click("Timeline");
  t.sees("Ready: Delete old orders", "Home");
});

test("refusing a change closes it", (t) => {
  t.click("Inbox");
  t.click(PURGE);
  t.click("Don't land it");
  t.click("Timeline");
  t.sees("Refused: Delete old orders", "Home");
});

test("a new question shows up by itself", (t) => {
  t.click("Inbox");
  const asked = t.server.decisions!.find(({ id }) => id === "ask_menu")!;
  t.server = { ...t.server, decisions: [...t.server.decisions!, { ...asked, id: "ask_logo", question: "Which logo?" }] };
  t.pull();
  t.sees("4 decisions for you");
  t.sees("Which logo?", "Decision list");
});

test("a question that its agent takes back goes away", (t) => {
  t.click("Inbox");
  t.server = { ...t.server, decisions: t.server.decisions!.map((one) => (one.id === "ask_menu" ? { ...one, status: "withdrawn" } : one)) };
  t.pull();
  t.sees("2 decisions for you");
  t.seesNo(MENU);
});

test("an answer without a connection goes out later", (t) => {
  t.click("Inbox");
  t.offline();
  t.click("On top");
  t.sees("Offline. Your answers go out later.");
  t.sees("2 decisions for you");
  t.equal(t.server.decisions!.find(({ id }) => id === "ask_menu")!.status, "open");
  t.online();
  t.equal(t.server.decisions!.find(({ id }) => id === "ask_menu")!.status, "answered");
});

test("an answer without a connection survives quitting the app", (t) => {
  t.click("Inbox");
  t.offline();
  t.click("On top");
  t.relaunch();
  t.sees("2 decisions for you");
  t.online();
  t.equal(t.server.decisions!.find(({ id }) => id === "ask_menu")!.answer, "On top");
});

test("two windows see the same answers", (t) => {
  t.click("Inbox");
  const other = t.client();
  other.click("Inbox");
  other.click("On top");
  other.flushSync();
  t.pull();
  t.sees("2 decisions for you");
});

test("when two windows answer at once, the second one hears about it", (t) => {
  t.click("Inbox");
  const other = t.client();
  other.click("Inbox");
  t.offline();
  t.click("On top");
  other.click("On the left");
  other.flushSync();
  t.online();
  t.sees("This was already answered or withdrawn.");
  t.click(MENU);
  t.sees("On the left", "Your answer");
});
