// The files of a Git diff, their lines, and the names that they define. Pierre reads the diff.
import { type FileDiffMetadata, parsePatchFiles } from "@pierre/diffs";

export type Kind = "same" | "add" | "drop";
export interface Line {
  kind: Kind;
  /** Its number in the old file, and in the new one. 0 where it isn't in that file. */
  old: number;
  now: number;
  text: string;
}
/** Lines that follow each other, and how many lines aren't in the diff before them. */
export interface Hunk {
  skipped: number;
  lines: Line[];
}
export interface FilePatch {
  path: string;
  isNew: boolean;
  isGone: boolean;
  added: number;
  removed: number;
  /** Characters in its longest line. */
  widest: number;
  hunks: Hunk[];
}

const kept = new Map<string, FilePatch[]>();
const KEEP = 12;

/** Reading a long diff takes a while, and pages ask for the same one again and again. */
export function filesOf(diff: string): FilePatch[] {
  const known = kept.get(diff);
  if (known) return known;
  const files = read(diff);
  const oldest = kept.keys().next().value;
  if (kept.size >= KEEP && oldest !== undefined) kept.delete(oldest);
  kept.set(diff, files);
  return files;
}

function read(diff: string): FilePatch[] {
  return parsePatchFiles(diff).flatMap(({ files }) => files).map((file) => {
    const { name: path, type } = file;
    const hunks = file.hunks.map((hunk) => ({ skipped: hunk.collapsedBefore, lines: linesOf(file, hunk) }));
    const lines = hunks.flatMap(({ lines }) => lines);
    const count = (kind: Kind) => lines.filter((line) => line.kind === kind).length;
    return { path, isNew: type === "new", isGone: type === "deleted", added: count("add"), removed: count("drop"), widest: lines.reduce((most, { text }) => Math.max(most, text.length), 0), hunks };
  });
}

function linesOf(file: FileDiffMetadata, hunk: FileDiffMetadata["hunks"][number]): Line[] {
  let [old, now] = [hunk.deletionStart, hunk.additionStart];
  const text = (line: string) => line.replace(/\r?\n$/, "").replaceAll("\t", "  ");
  return hunk.hunkContent.flatMap((part): Line[] => {
    const { additionLineIndex: next, deletionLineIndex: before } = part;
    if (part.type === "context") return file.additionLines.slice(next, next + part.lines).map((line) => ({ kind: "same", old: old++, now: now++, text: text(line) }));
    return [
      ...file.deletionLines.slice(before, before + part.deletions).map((line): Line => ({ kind: "drop", old: old++, now: 0, text: text(line) })),
      ...file.additionLines.slice(next, next + part.additions).map((line): Line => ({ kind: "add", old: 0, now: now++, text: text(line) })),
    ];
  });
}

let last: { diffs: readonly string[]; files: FilePatch[] } | undefined;

/** One file for each path, with what each commit did to it below each other. */
export function joined(diffs: readonly string[]): FilePatch[] {
  if (diffs.length === 1) return filesOf(diffs[0]!);
  if (last?.diffs.length !== diffs.length || last.diffs.some((diff, index) => diff !== diffs[index])) last = { diffs, files: join(diffs) };
  return last.files;
}

/** What two commits change in the same file. */
const both = (before: FilePatch, file: FilePatch): FilePatch => ({ ...file, isNew: before.isNew, added: before.added + file.added, removed: before.removed + file.removed, widest: Math.max(before.widest, file.widest), hunks: [...before.hunks, ...file.hunks] });

function join(diffs: readonly string[]): FilePatch[] {
  const files = new Map<string, FilePatch>();
  for (const file of diffs.flatMap(filesOf)) {
    const before = files.get(file.path);
    files.set(
      file.path,
      before
        ? both(before, file)
        : file,
    );
  }
  return [...files.values()];
}

export const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
export const folderOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf("/")));

export const GROUPS = ["Implementation", "Tests", "Agent guidance", "Documentation", "Build & dependencies"] as const;
export type FileGroup = (typeof GROUPS)[number];
const LOCKS = ["bun.lock", "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "Cargo.lock"];
export const isGenerated = (path: string): boolean => LOCKS.includes(nameOf(path));

export function groupOf(path: string): FileGroup {
  const name = nameOf(path);
  if (/\.(test|spec)\./.test(name)) return "Tests";
  if (name === "AGENTS.md" || name === "CLAUDE.md") return "Agent guidance";
  if (/\.mdx?$/.test(name)) return "Documentation";
  if (isGenerated(path) || name === "package.json") return "Build & dependencies";
  return "Implementation";
}
export const sumOf = (files: readonly FilePatch[]) => files.reduce((sum, { added, removed }) => ({ added: sum.added + added, removed: sum.removed + removed }), { added: 0, removed: 0 });

export interface Place {
  path: string;
  line: number;
}
const DEFINES = /^(\s*)(?:[a-z]+\s+){0,3}(?:function|class|interface|type|enum|const|let)\s+([A-Za-z_$][\w$]*)/;

interface Definition extends Place {
  /** Not inside of something else, so that other files can use it. */
  isTop: boolean;
}

const names = new WeakMap<FilePatch[], Map<string, Definition[]>>();

/** Where the change defines each name. The ones at the top of a file come first. */
function definitionsIn(files: FilePatch[]): Map<string, Definition[]> {
  const known = names.get(files);
  if (known) return known;
  const found = new Map<string, Definition[]>();
  for (const { path, hunks } of files) {
    if (!/\.[cm]?[jt]sx?$/.test(path)) continue;
    for (const { lines } of hunks) {
      for (const { now, text } of lines) {
        const match = now > 0 ? DEFINES.exec(text) : null;
        if (!match) continue;
        const [, indent, name] = match as unknown as [string, string, string];
        const places = found.get(name) ?? [];
        if (indent) places.push({ path, line: now, isTop: false });
        else places.unshift({ path, line: now, isTop: true });
        found.set(name, places);
      }
    }
  }
  names.set(files, found);
  return found;
}

/** Where this line is in the file as it is now. A removed line isn't in it, so it's where the next one is, or the one before. */
export function placeIn(lines: readonly (Line | undefined)[], line: Line): number {
  if (line.now) return line.now;
  const at = lines.indexOf(line);
  return lines.slice(at).find((one) => one?.now)?.now ?? lines.slice(0, at).findLast((one) => one?.now)?.now ?? 0;
}

/** Seen from `path`, because a name can be in more than one file. */
export const definitionOf = (files: FilePatch[], name: string, path: string): Place | undefined => {
  const places = definitionsIn(files).get(name);
  return places?.find((one) => one.path === path) ?? places?.find(({ isTop }) => isTop);
};
