import { test, type AppTest } from "doomed/test";
import { add, AT, merged } from "../test/person";
import { historyOf } from "./lanes";
import type { Db } from "./rows";

const history = (t: AppTest, most = 80) => historyOf(t.db as unknown as Db, "shop", AT, most);
const laneOf = (t: AppTest, title: string) => history(t).rows.find(({ lane }) => lane?.title === title)?.lane;

test("a merged branch goes from the row where it started to the row where it merged", (t) => {
  const { rows } = history(t);
  const lane = laneOf(t, "Load photos faster")!;
  t.equal([rows[lane.top]!.kind, rows[lane.bottom]!.kind], ["merged", "started"]);
  t.equal([lane.ends, lane.live], ["merged", false]);
});

test("work that waits for a person reaches the row that asks for it", (t) => {
  const { rows } = history(t);
  const lane = laneOf(t, "Delete old orders")!;
  t.equal([rows[lane.top]!.kind, lane.ends], ["waiting", "waiting"]);
});

test("a branch with a new push is being worked on", (t) => {
  t.equal(laneOf(t, "Sell gift cards")!.live, true);
  t.equal(history(t).working.map(({ name }) => name).includes("cleo"), true);
});

test("lanes that are there at the same time have their own columns", (t) => {
  const lanes = [...new Set(history(t).rows.flatMap(({ lane }) => lane ?? []))];
  const clashes = lanes.flatMap((one, index) => lanes.slice(index + 1).filter((other) => one.column === other.column && one.top <= other.bottom && other.top <= one.bottom).map((other) => `${one.title} and ${other.title}`));
  t.equal(clashes, []);
});

test("a branch that started before the oldest row goes on past it", (t) => {
  const { rows, older } = history(t, 3);
  const lane = rows.find(({ lane }) => lane?.title === "Sell gift cards")?.lane;
  t.equal(older > 0, true);
  t.equal([lane?.starts, lane?.bottom], [false, rows.length - 1]);
});

test("what got to trunk in one step has no lane", (t) => {
  add(t, "changes", [merged("one", "shop", "Fix a typo", 5)]);
  const row = history(t).rows.find(({ title }) => title === "Fix a typo");
  t.equal([row?.kind, row?.lane], ["merged", undefined]);
});
