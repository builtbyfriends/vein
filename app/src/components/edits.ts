// Blended diffs: only the file as it is now, with marks for what was edited, and what is gone hidden between its lines.
// After https://markdotto.com/blog/blended-diffs
import { type ChangeObject, diffWordsWithSpace } from "diff";
import type { FilePatch, Hunk, Line } from "./patch";

/** From the first character to the one after the last. */
export type Range = readonly [from: number, to: number];
/** A line that took the place of another one that is much like it. */
export interface Edit {
  old: Line;
  now: Line;
  /** New words, in the new text. */
  added: Range[];
  /** Where words are gone, in the new text. */
  gone: number[];
  /** Removed words, in the old text. */
  removed: Range[];
}
export interface Blend {
  /** Has no lines that were edited, only what they are now. The other removed lines are where they were. */
  hunks: Hunk[];
  /** By the old line, and by the new one. */
  edits: Map<Line, Edit>;
}

/** Lines with less than this in common are different lines, not edits of each other. */
const ALIKE = 0.5;
/** Longer blocks are rewritten and not edited, and comparing all their lines would take long. */
const LONGEST = 60;

const known = new WeakMap<FilePatch, Blend>();

export function blended(file: FilePatch): Blend {
  const before = known.get(file);
  if (before) return before;
  const edits = new Map<Line, Edit>();
  const hunks = file.hunks.map(({ skipped, lines }) => ({ skipped, lines: blocksOf(lines).flatMap((block) => ("same" in block ? [block.same] : blockOf(block.drops, block.adds, edits))) }));
  const blend = { hunks, edits };
  known.set(file, blend);
  return blend;
}

type Block = { same: Line } | { drops: Line[]; adds: Line[] };
function blocksOf(lines: readonly Line[]): Block[] {
  const blocks: Block[] = [];
  for (const line of lines) {
    if (line.kind === "same") {
      blocks.push({ same: line });
      continue;
    }
    let last = blocks.at(-1);
    if (!last || "same" in last) blocks.push((last = { drops: [], adds: [] }));
    (line.kind === "drop" ? last.drops : last.adds).push(line);
  }
  return blocks;
}

/** The lines of a block in the order that they show, and puts what was edited in `edits`. */
function blockOf(drops: readonly Line[], adds: readonly Line[], edits: Map<Line, Edit>): Line[] {
  if (Math.max(drops.length, adds.length) > LONGEST) return [...drops, ...adds];
  const lines: Line[] = [];
  let next = 0;
  let waiting: Line[] = [];
  for (const now of adds) {
    const found = closest(drops.slice(next), now);
    if (found) {
      lines.push(...drops.slice(next, next + found.at), ...waiting);
      waiting = [];
      next += found.at + 1;
      edits.set(found.edit.old, found.edit);
      edits.set(now, found.edit);
      lines.push(now);
    } else waiting.push(now);
  }
  return [...lines, ...drops.slice(next), ...waiting];
}

function closest(drops: readonly Line[], now: Line): { at: number; edit: Edit } | undefined {
  let best: { at: number; parts: ChangeObject<string>[]; alike: number } | undefined;
  for (const [at, old] of drops.entries()) {
    const longest = Math.max(old.text.trim().length, now.text.trim().length);
    // Lines this different in length can't have enough in common.
    if (Math.min(old.text.trim().length, now.text.trim().length) < ALIKE * longest) continue;
    const parts = diffWordsWithSpace(old.text, now.text);
    const same = parts.reduce((sum, { added, removed, value }) => sum + (added || removed ? 0 : value.trim().length), 0);
    const alike = same / Math.max(1, longest);
    if (alike >= ALIKE && alike > (best?.alike ?? 0)) best = { at, parts, alike };
  }
  return best && { at: best.at, edit: editOf(drops[best.at]!, now, best.parts) };
}

function editOf(old: Line, now: Line, parts: readonly ChangeObject<string>[]): Edit {
  const edit: Edit = { old, now, added: [], gone: [], removed: [] };
  let [before, after] = [0, 0];
  for (const { value, added, removed } of parts) {
    const lead = value.length - value.trimStart().length;
    const words = (at: number): Range => [at + lead, at + lead + value.trim().length];
    if (value.trim() && added) edit.added.push(words(after));
    if (value.trim() && removed) {
      edit.removed.push(words(before));
      // Words with only a space between them went together.
      const last = edit.gone.at(-1);
      if (last === undefined || now.text.slice(last, after).trim()) edit.gone.push(after);
    }
    if (!added) before += value.length;
    if (!removed) after += value.length;
  }
  return edit;
}

const DEFINES = /^(\s*)(?:[a-z]+\s+){0,3}(function|class|interface|type|enum|const|let|def|fn|struct)\s+([A-Za-z_$][\w$]*)/;
const count = (many: number, what: string) => `${many} ${what}${many === 1 ? "" : "s"}`;

export const clipped = (text: string, most = 48) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);

/** Says what lines were, from their text alone: "Removed 2 imports (3 lines)". */
export function removedLabel(lines: readonly Line[]): string {
  const code = lines.map(({ text }) => text).filter((text) => text.trim());
  const size = lines.length === 1 ? "" : ` (${lines.length} lines)`;
  if (code.length === 0) return `Removed ${count(lines.length, "blank line")}`;
  if (code.every((text) => /^\s*(\/\/|\/?\*|#(?!!))/.test(text))) return `Removed a comment${size}`;
  const defined = code.map((text) => DEFINES.exec(text)).filter((found) => found !== null);
  const outer = Math.min(...code.map((text) => text.length - text.trimStart().length));
  const names = defined.filter((found) => found[1]!.length === outer).map((found) => ({ kind: found[2]!, name: found[3]! }));
  const imports = code.filter((text) => /^\s*import\b/.test(text)).length;
  const parts = [
    ...(imports > 0 ? [count(imports, "import")] : []),
    ...(names.length === 1 ? [`${names[0]!.kind} ${names[0]!.name}`] : names.slice(0, 2).map(({ name }) => name)),
    ...(names.length > 2 ? [`${names.length - 2} more`] : []),
  ];
  if (parts.length === 0) return code.length === 1 && /\w{3}/.test(code[0]!) ? `Removed ${clipped(code[0]!.trim())}${size}` : `Removed ${count(lines.length, "line")}`;
  const [end, ...start] = parts.toReversed();
  return `Removed ${start.length > 0 ? `${start.toReversed().join(", ")} and ${end}` : end}${size}`;
}
