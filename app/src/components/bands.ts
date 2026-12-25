// Cuts a file into what shows below each other: code, folded lines, and what people and agents said.
import { blended } from "./edits";
import type { FilePatch, Line } from "./patch";

export interface Said {
  id: string;
  by: string;
  person: boolean;
  at: number;
  text: string;
}
export interface Thread {
  /** The finding, or the line if there is none. */
  id: string;
  line: number;
  finding?: { by: string; at: number; start: number; line: number; priority: string; title: string; body: string; resolved: boolean };
  said: Said[];
}
export type Band =
  | { kind: "code"; lines: Line[] }
  /** `id` is empty for lines that aren't in the diff, so that nobody can unfold those. */
  | { kind: "gap"; id: string; count: number; what: string }
  /** Removed lines, which hide between the others until someone opens them. */
  | { kind: "cut"; id: string; lines: Line[] }
  | { kind: "thread"; thread: Thread }
  | { kind: "back" };

export interface Cut {
  threads: readonly Thread[];
  opened: Readonly<Record<string, boolean>>;
  /** Only the lines around threads. */
  onlyThreads: boolean;
  /** The line that someone went to. */
  target: number;
  split: boolean;
}
const AROUND = 3;
const WORTH_FOLDING = 4;

export function bandsOf(file: FilePatch, { threads, opened, onlyThreads, target, split }: Cut): Band[] {
  const bands: Band[] = [];
  const at = new Map(threads.map((thread) => [thread.line, thread]));
  const near = (line: Line) => threads.some((thread) => line.now >= (thread.finding?.start ?? thread.line) - 2 && line.now <= thread.line);
  const placed = new Set<Thread>();
  for (const { skipped, lines } of split || file.isGone ? file.hunks : blended(file).hunks) {
    if (skipped > 0) bands.push({ kind: "gap", id: "", count: skipped, what: "unchanged" });
    const shown = lines.map((line, index) =>
      onlyThreads ? near(line) : line.kind !== "same" || line.now === target || lines.slice(Math.max(0, index - AROUND), index + AROUND + 1).some(({ kind }) => kind !== "same"),
    );
    let index = 0;
    while (index < lines.length) {
      let end = index;
      while (end < lines.length && shown[end] === shown[index]) end++;
      const some = lines.slice(index, end);
      const id = `gap:${file.path}:${some[0]!.now}:${some[0]!.old}`;
      if (!shown[index] && some.length >= WORTH_FOLDING && !opened[id]) bands.push({ kind: "gap", id, count: some.length, what: some.every(({ kind }) => kind === "add") ? "added" : some.every(({ kind }) => kind === "same") ? "unchanged" : "more" });
      else {
        for (const line of some) {
          if (target > 0 && line.now === target) bands.push({ kind: "back" });
          const last = bands[bands.length - 1];
          if (line.kind === "drop" && !split && !file.isGone) {
            if (last?.kind === "cut") last.lines.push(line);
            else bands.push({ kind: "cut", id: `cut:${file.path}:${line.old}`, lines: [line] });
          } else if (last?.kind === "code") last.lines.push(line);
          else bands.push({ kind: "code", lines: [line] });
          const thread = line.now > 0 ? at.get(line.now) : undefined;
          if (thread) {
            bands.push({ kind: "thread", thread });
            placed.add(thread);
          }
        }
      }
      index = end;
    }
  }
  // Their lines are gone, or not in these commits.
  for (const thread of threads) if (!placed.has(thread)) bands.push({ kind: "thread", thread });
  return bands;
}

/** Old and new lines beside each other. */
export function pairs(lines: readonly Line[]): [Line | undefined, Line | undefined][] {
  const out: [Line | undefined, Line | undefined][] = [];
  let index = 0;
  while (index < lines.length) {
    if (lines[index]!.kind === "same") {
      out.push([lines[index], lines[index]]);
      index++;
      continue;
    }
    const drops: Line[] = [];
    const adds: Line[] = [];
    for (; index < lines.length && lines[index]!.kind !== "same"; index++) (lines[index]!.kind === "drop" ? drops : adds).push(lines[index]!);
    for (let row = 0; row < Math.max(drops.length, adds.length); row++) out.push([drops[row], adds[row]]);
  }
  return out;
}

/** Lines longer than `columns` go on in the next row. */
export const rowsOf = (line: Line | undefined, columns: number): number => (columns && line ? Math.max(1, Math.ceil(line.text.length / columns)) : 1);

export const ROW = 20;
export const TOP = 36;
export const GAP = 28;
/** Between the lines that were around removed ones. */
export const CUT = 16;
const REPLY = 60;
export const WRAP_AT = 100;

/** Exact for code. For threads it is a guess, because only the window knows how wide text is. */
export function heightOf(band: Band, look: { split: boolean; wrap: boolean }, isOpen: (id: string) => boolean): number {
  if (band.kind === "gap" || band.kind === "back") return GAP;
  if (band.kind === "thread") {
    const { thread } = band;
    if (!isOpen(thread.id)) return 54;
    return 60 + REPLY + thread.said.length * 60 + (thread.finding ? 80 + Math.ceil(thread.finding.body.length / 110) * 22 : 0);
  }
  if (band.kind === "cut" && !isOpen(band.id)) return CUT;
  const cut = band.kind === "cut" ? CUT : 0;
  const columns = look.wrap ? WRAP_AT : 0;
  if (look.split) return ROW * pairs(band.lines).reduce((sum, [old, now]) => sum + Math.max(rowsOf(old, columns / 2), rowsOf(now, columns / 2)), 0);
  return cut + ROW * band.lines.reduce((sum, line) => sum + rowsOf(line, columns), 0);
}
