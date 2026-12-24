import { expect, test } from "bun:test";
import { colorsOf } from "../src/components/highlight";
import { filesOf, placeIn } from "../src/components/patch";
import { ink } from "../src/tokens";

test("a removed line leads back to the line that took its place", () => {
  const [file] = filesOf("diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -4,3 +4,3 @@\n one\n-two\n+zwei\n three\n@@ -20,2 +20,1 @@\n last\n-gone\n");
  const lines = file!.hunks.flatMap((hunk) => hunk.lines);
  const at = (text: string) => placeIn(lines, lines.find((line) => line.text === text)!);
  expect(["one", "two", "zwei", "three", "gone"].map(at)).toEqual([4, 5, 5, 6, 20]);
});

const patchOf = (path: string, ...lines: string[]) => filesOf(`diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1,1 +1,${lines.length} @@\n${lines.join("\n")}\n`)[0]!;

test("a diff that the hub cut off still shows what is left", () => {
  const [file] = filesOf("diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,9 +1,9 @@\n one\n-two\n+zwei\n… the rest is too long to show here");
  expect(file).toMatchObject({ path: "a.ts", added: 1, removed: 1 });
  expect(file!.hunks[0]!.lines.map(({ text }) => text)).toEqual(["one", "two", "zwei"]);
});

test("a file name with accents is readable", () => {
  expect(filesOf('diff --git "a/caf\\303\\251.ts" "b/caf\\303\\251.ts"\n--- "a/caf\\303\\251.ts"\n+++ "b/caf\\303\\251.ts"\n@@ -1 +1 @@\n-a\n+b\n')[0]!.path).toBe("café.ts");
});

test("every name in code is on its own, and no text gets lost", () => {
  const file = patchOf("a.ts", " // Runs it", "+const [out] = await Promise.all([run.stdout.text(), ...env]);");
  const [comment, code] = file.hunks[0]!.lines.map((line) => colorsOf(file).get(line)!);
  expect(comment!.map(([, text, color]) => [text.trim(), color])).toEqual([["// Runs it", ink.codeComment]]);
  expect(code!.map(([, text]) => text)).toEqual(expect.arrayContaining(["run", "env"]));
  expect(code!.map(([, text]) => text).join("")).toBe(file.hunks[0]!.lines[1]!.text);
  expect(code!.every(([at, text]) => file.hunks[0]!.lines[1]!.text.startsWith(text, at))).toBe(true);
});

test("removed lines don't change the colors of the lines after them", () => {
  const file = patchOf("a.ts", "-/* old", "+let a;", " let b;");
  const colors = colorsOf(file);
  expect(file.hunks[0]!.lines.map((line) => colors.get(line)![0]![2])).toEqual([ink.codeComment, ink.codeKeyword, ink.codeKeyword]);
});
