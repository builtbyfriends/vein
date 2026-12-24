import { test } from "doomed/test";
import { write } from "../test/person";

test("tasks are grouped by how far they are", (t) => {
  t.click("Tasks");
  t.sees("Add a menu", "In progress");
  t.sees("Search for products", "Open");
});

test("a task needs a title", (t) => {
  t.click("Tasks");
  t.click("New task");
  t.disabled("Open task");
  write(t, "Title", "  ");
  t.disabled("Open task");
  write(t, "Title", "Sell gift cards");
  t.enabled("Open task");
});

test("a canceled task keeps its draft", (t) => {
  t.click("Tasks");
  t.click("New task");
  write(t, "Title", "Sell gift cards");
  t.click("Cancel");
  t.seesNo("Sell gift cards", "Task list");
  t.click("New task");
  t.click("Open task");
  t.sees("Sell gift cards", "Task list");
});

test("pressing Enter in the title opens the task", (t) => {
  t.click("Tasks");
  t.click("New task");
  write(t, "Title", "Sell gift cards");
  t.key("Enter");
  t.sees("Sell gift cards", "Open");
});

test("a task that the hub refuses says why", (t) => {
  t.rejectNext("createTask", "forbidden", "This repository is read-only.");
  t.click("Tasks");
  t.click("New task");
  write(t, "Title", "Sell gift cards");
  t.click("Open task");
  t.flushSync();
  t.sees("This repository is read-only.");
  t.seesNo("Sell gift cards", "Open");
});

test("tasks of one repository can show alone", (t) => {
  t.click("Tasks");
  t.click("tasks-in-trigger");
  t.click("shop");
  t.sees("Add a menu", "Task list");
  t.click("tasks-in-trigger");
  t.click("All repositories");
  t.sees("Add a menu", "Task list");
});

test("a task says who has it and who opened it", (t) => {
  t.click("Tasks");
  t.click("Search for products");
  t.sees("Nobody yet");
  t.sees("ada");
  t.click("Tasks");
  t.click("Add a menu");
  t.sees("bob");
  t.sees("Zack");
});

test("a task lists its changes", (t) => {
  t.click("Tasks");
  t.click("Add a menu");
  t.click("change-bnd_menu");
  t.sees("Passed", "Facts");
});

test("a comment needs words", (t) => {
  t.click("Tasks");
  t.click("Search for products");
  t.disabled("Add comment");
  write(t, "Comment", " ");
  t.disabled("Add comment");
});

test("comments are drafts of their own task", (t) => {
  t.click("Tasks");
  t.click("Search for products");
  write(t, "Comment", "By name and by color");
  t.click("Tasks");
  t.click("Add a menu");
  t.seesNo("By name and by color");
  t.disabled("Add comment");
});

test("a comment that the hub refuses says why", (t) => {
  t.rejectNext("comment", "too_long", "That is too long.");
  t.click("Tasks");
  t.click("Search for products");
  write(t, "Comment", "By name");
  t.click("Add comment");
  t.flushSync();
  t.sees("That is too long.");
  t.seesNo("By name", "Task history");
});

test("closing a task moves it to the finished ones", (t) => {
  t.click("Tasks");
  t.click("Search for products");
  t.click("Close task");
  t.sees("closed this task", "Task history");
  t.click("Tasks");
  t.sees("Search for products", "Finished");
});

test("reopening a task takes it from the agent that had it", (t) => {
  t.click("Tasks");
  t.click("Add a menu");
  t.click("Close task");
  t.click("Reopen task");
  t.sees("Nobody yet");
});

test("a task that an agent claims says so in every window", (t) => {
  t.click("Tasks");
  t.server = { ...t.server, tasks: t.server.tasks!.map((task) => (task.id === "task_search" ? { ...task, status: "working", agent: "ada" } : task)) };
  t.pull();
  t.sees("Search for products", "In progress");
});

test("a task that isn't here says so", (t) => {
  t.do("router.push", { path: "/tasks/gone" });
  t.sees("This task isn't here");
});
