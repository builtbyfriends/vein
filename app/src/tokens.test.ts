import { contrast } from "doomed";
import { test } from "doomed/test";
import { design, ink } from "./tokens";

test("code and line numbers are readable on every line", (t) => {
  const { surfaceLow } = design.color!;
  const behind = { surfaceLow: surfaceLow!, addedLine: ink.addedLine, removedLine: ink.removedLine, aimedLine: ink.aimedLine };
  const words = Object.values(ink).filter(({ name }) => name.startsWith("code") || ["addedNumber", "editedNumber", "removedNumber"].includes(name));
  const hard = words.flatMap((word) =>
    Object.entries(behind).flatMap(([name, line]) => (["light", "dark"] as const).filter((theme) => contrast(word[theme], line[theme]) < 4.5).map((theme) => `${word.name} on ${name} (${theme}): ${contrast(word[theme], line[theme]).toFixed(1)}`)),
  );
  t.equal(hard, []);
});
