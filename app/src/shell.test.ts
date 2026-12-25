import { test, type AppTest } from "doomed/test";
import { openChange, write } from "../test/person";
import { design } from "./tokens";

/** Moves the focus with Tab until it is on a control. */
const tabTo = (t: AppTest, label: string) => {
  for (let steps = 0; steps < 80; steps++) {
    if (t.focused === label) return;
    t.key("Tab");
  }
  throw new Error(`Tab never got to "${label}"`);
};

test("someone can answer a question without a mouse", (t) => {
  tabTo(t, "Inbox");
  t.key("Enter");
  tabTo(t, "On top");
  t.key("Enter");
  t.sees("2 decisions for you");
});

test("someone can open a task without a mouse", (t) => {
  tabTo(t, "Tasks");
  t.key("Enter");
  tabTo(t, "New task");
  t.key("Enter");
  tabTo(t, "Title");
  for (const key of "Gifts") t.key(key);
  t.key("Enter");
  t.sees("Gifts", "Open");
});

test("Escape closes a menu", (t) => {
  openChange(t, "Delete old orders");
  t.click("More");
  t.sees("Copy link", "Change actions");
  t.key("Escape");
  t.seesNo("Copy link");
});

test("Backspace takes back the last letter", (t) => {
  t.click("Inbox");
  write(t, "Your own answer", "Left!");
  t.key("Backspace");
  t.key("Enter");
  t.click("Where should the menu go?");
  t.sees("Left", "Your answer");
  t.seesNo("Left!", "Your answer");
});

for (const [width, theme] of [[1440, "dark"], [1240, "dark"], [1160, "dark"], [1240, "light"]] as const) {
  test(`nothing overlaps, gets cut off or is hard to read at ${width} wide in ${theme} mode`, (t) => {
    const look = () => void t.audit({ width, height: 900, design, isDark: theme === "dark" });
    look();
    for (const page of ["Timeline", "Inbox", "Tasks", "Agents", "Code"]) {
      t.click(page);
      look();
    }
    for (const page of ["Overview", "Guide", "Diff"] as const) {
      openChange(t, "Delete old orders", page);
      look();
    }
  });
}
