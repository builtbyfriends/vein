import { expect, test } from "bun:test";
import { filesOf, placeIn } from "../src/components/patch";

test("a removed line leads back to the line that took its place", () => {
  const [file] = filesOf("diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -4,3 +4,3 @@\n one\n-two\n+zwei\n three\n@@ -20,2 +20,1 @@\n last\n-gone\n");
  const lines = file!.hunks.flatMap((hunk) => hunk.lines);
  const at = (text: string) => placeIn(lines, lines.find((line) => line.text === text)!);
  expect(["one", "two", "zwei", "three", "gone"].map(at)).toEqual([4, 5, 5, 6, 20]);
});
