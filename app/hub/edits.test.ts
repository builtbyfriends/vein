import { expect, test } from "bun:test";
import { bandsOf } from "../src/components/bands";
import { blended, removedLabel } from "../src/components/edits";
import { filesOf, type FilePatch } from "../src/components/patch";

const patchOf = (...lines: string[]): FilePatch => {
  const count = (sign: string) => lines.filter((line) => line[0] === " " || line[0] === sign).length;
  return filesOf(`diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,${count("-")} +1,${count("+")} @@\n${lines.join("\n")}\n`)[0]!;
};
const linesOf = (file: FilePatch) => blended(file).hunks[0]!.lines;
const labelOf = (...lines: string[]) => removedLabel(patchOf(...lines.map((line) => `-${line}`), " end").hunks[0]!.lines.filter(({ kind }) => kind === "drop"));

test("an edited line is one line, which knows what is new and what is gone", () => {
  const file = patchOf(" a", "-import { useEffect } from 'react';", "+import { useEffect, useState } from 'react';", "-import { Grid, Column, Row } from './layout';", "+import { Column, Row } from './layout';", " b");
  expect(linesOf(file).map(({ now, text }) => `${now} ${text}`)).toEqual(["1 a", "2 import { useEffect, useState } from 'react';", "3 import { Column, Row } from './layout';", "4 b"]);
  const [, first, second] = linesOf(file);
  const [one, two] = [blended(file).edits.get(first!)!, blended(file).edits.get(second!)!];
  expect(one.added.map(([from, to]) => first!.text.slice(from, to)).join("")).toBe(",useState");
  expect(one.gone).toEqual([]);
  expect(two.added).toEqual([]);
  expect(two.gone).toEqual(["import { ".length]);
  expect(two.removed.map(([from, to]) => two.old.text.slice(from, to))).toEqual(["Grid,"]);
});

test("lines that aren't alike stay a removed line and a new one", () => {
  const file = patchOf("-return 1;", "+const total = sum(prices);", " end");
  expect(linesOf(file).map(({ kind }) => kind)).toEqual(["drop", "add", "same"]);
  expect(blended(file).edits.size).toBe(0);
});

test("an edit finds its old line further down, and the lines before it stay removed", () => {
  const file = patchOf("-const gone = true;", "-export const rate = 0.2;", "+// The rate of 2026", "+export const rate = 0.25;", " end");
  expect(linesOf(file).map(({ kind, text }) => `${kind} ${text}`)).toEqual(["drop const gone = true;", "add // The rate of 2026", "add export const rate = 0.25;", "same end"]);
});

test("each line of the diff is there once, or is what another one was", () => {
  const file = patchOf(" a", "-one two three", "-four five six", "-x", "+one two 3", "+new", "+four five 6", " b", "-last", " c");
  const { hunks, edits } = blended(file);
  const seen = [...hunks[0]!.lines, ...new Set([...edits.values()].map(({ old }) => old))];
  expect(new Set(seen)).toEqual(new Set(file.hunks[0]!.lines));
  expect(seen.length).toBe(file.hunks[0]!.lines.length);
  expect(hunks[0]!.lines.filter(({ now }) => now).map(({ now }) => now)).toEqual([1, 2, 3, 4, 5, 6]);
});

test("removed lines are one band, and the code goes on after it", () => {
  const cut = { threads: [], opened: {}, onlyThreads: false, target: 0 };
  const file = patchOf(" a", "-gone();", "-gone(2);", " b");
  expect(bandsOf(file, { ...cut, split: false }).map((band) => (band.kind === "code" || band.kind === "cut" ? [band.kind, band.lines.length] : band.kind))).toEqual([["code", 1], ["cut", 2], ["code", 1]]);
  expect(bandsOf(file, { ...cut, split: true }).map(({ kind }) => kind)).toEqual(["code"]);
});

test("the label says what was removed", () => {
  expect(labelOf("import a from 'a';", "import b from 'b';")).toBe("Removed 2 imports (2 lines)");
  expect(labelOf("export async function load() {", "  const x = 1;", "}")).toBe("Removed function load (3 lines)");
  expect(labelOf("import a from 'a';", "", "const a = 1;", "const b = 2;", "const c = 3;")).toBe("Removed 1 import, a, b and 1 more (5 lines)");
  expect(labelOf("// Why", "// it is so")).toBe("Removed a comment (2 lines)");
  expect(labelOf("", "")).toBe("Removed 2 blank lines");
  expect(labelOf("  total(1);")).toBe("Removed total(1);");
  expect(labelOf("}")).toBe("Removed 1 line");
  expect(labelOf("  total(1);", "}")).toBe("Removed 2 lines");
});
