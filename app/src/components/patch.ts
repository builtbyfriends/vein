// Reads the text of a Git diff into files, blocks of lines, and the names that they define.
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
  const files: FilePatch[] = [];
  let file: FilePatch | undefined;
  let lines: Line[] | undefined;
  let old = 0;
  let now = 0;
  for (const row of diff.split("\n")) {
    if (row.startsWith("diff --git ")) {
      file = { path: row.slice(row.lastIndexOf(" b/") + 3), isNew: false, isGone: false, added: 0, removed: 0, widest: 0, hunks: [] };
      files.push(file);
      lines = undefined;
      now = 0;
      continue;
    }
    if (!file) continue;
    const start = row.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
    if (start) {
      const skipped = Math.max(0, Number(start[2]) - Math.max(now, 1));
      [old, now] = [Number(start[1]), Number(start[2])];
      lines = [];
      file.hunks.push({ skipped, lines });
      continue;
    }
    if (!lines) {
      if (row.startsWith("new file")) file.isNew = true;
      if (row.startsWith("deleted file")) file.isGone = true;
      continue;
    }
    const kind: Kind | undefined = row[0] === "+" ? "add" : row[0] === "-" ? "drop" : row[0] === " " ? "same" : undefined;
    if (!kind) continue;
    const text = row.slice(1).replaceAll("\t", "  ");
    lines.push({ kind, old: kind === "add" ? 0 : old++, now: kind === "drop" ? 0 : now++, text });
    file.widest = Math.max(file.widest, text.length);
    if (kind === "add") file.added++;
    if (kind === "drop") file.removed++;
  }
  return files;
}

let last: { diffs: readonly string[]; files: FilePatch[] } | undefined;

/** One file for each path, with what each commit did to it below each other. */
export function joined(diffs: readonly string[]): FilePatch[] {
  if (diffs.length === 1) return filesOf(diffs[0]!);
  if (last?.diffs.length !== diffs.length || last.diffs.some((diff, index) => diff !== diffs[index])) last = { diffs, files: join(diffs) };
  return last.files;
}

function join(diffs: readonly string[]): FilePatch[] {
  const files = new Map<string, FilePatch>();
  for (const file of diffs.flatMap(filesOf)) {
    const before = files.get(file.path);
    files.set(
      file.path,
      before
        ? { ...file, isNew: before.isNew, added: before.added + file.added, removed: before.removed + file.removed, widest: Math.max(before.widest, file.widest), hunks: [...before.hunks, ...file.hunks] }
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
