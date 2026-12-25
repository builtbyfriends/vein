// Blended diffs: only the file as it is now, with marks for what was edited, and what is gone hidden between its lines.
// After https://markdotto.com/blog/blended-diffs
import { editsOf, type LineEdit } from "@doomed/code";
import type { FilePatch, Hunk, Line } from "./patch";

/** A line that took the place of another one that is much like it, and which words are new, gone or removed. */
export interface Edit extends Pick<LineEdit, "added" | "gone" | "removed"> {
  old: Line;
  now: Line;
}
export interface Blend {
  /** Has no lines that were edited, only what they are now. The other removed lines are where they were. */
  hunks: Hunk[];
  /** By the old line, and by the new one. */
  edits: Map<Line, Edit>;
}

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
    let last = blocks[blocks.length - 1];
    if (!last || "same" in last) blocks.push((last = { drops: [], adds: [] }));
    (line.kind === "drop" ? last.drops : last.adds).push(line);
  }
  return blocks;
}

/** The lines of a block in the order that they show, and puts what was edited in `edits`. */
function blockOf(drops: readonly Line[], adds: readonly Line[], edits: Map<Line, Edit>): Line[] {
  const lines: Line[] = [];
  let [dropped, added] = [0, 0];
  for (const { before, after, added: fresh, gone, removed } of editsOf(drops.map(({ text }) => text), adds.map(({ text }) => text))) {
    const [old, now] = [drops[before]!, adds[after]!];
    lines.push(...drops.slice(dropped, before), ...adds.slice(added, after), now);
    [dropped, added] = [before + 1, after + 1];
    const edit: Edit = { old, now, added: fresh, gone, removed };
    edits.set(old, edit).set(now, edit);
  }
  return [...lines, ...drops.slice(dropped), ...adds.slice(added)];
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
