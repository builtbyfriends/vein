// What the Guide and the Diff share: the files of a change, and a card for each of them.
import type { Used } from "doomed";
import { bandsOf, heightOf, TOP, type Cut, type Thread } from "./components/bands";
import { testsIn, type CardProps, type Hands } from "./components/file";
import { filesOf, groupOf, isGenerated, joined, type FilePatch, type Place } from "./components/patch";
import { fileItems } from "./menus";
import { cardId, lineId, pathOf, type Review } from "./review";
import type { Router } from "./router";
import type { Change, Db } from "./rows";

/** Between two cards. */
export const APART = 16;
/** Code is drawn from this far above the top of the page to this far below it. */
const [ABOVE, BELOW] = [1400, 2600];
/** A page that is scrolled less than this is at its start. */
export const START = 24;
/** How much of a page shows at least. */
const SEEN = 700;

/** By the path of their file. */
export function threadsOf(change: Change, db: Db, drafts: Readonly<Record<string, string>>): Map<string, Thread[]> {
  const threads = new Map<string, Thread[]>();
  const add = (path: string, thread: Thread) => threads.set(path, [...(threads.get(path) ?? []), thread]);
  const notes = db.notes.by("byChange", change.id).toSorted((one, other) => one.at - other.at);
  const said = (note: (typeof notes)[number]) => ({ id: note.id, by: note.by, person: !db.agents.has(note.by), at: note.at, text: note.text });
  for (const finding of db.findings.by("byChange", change.id)) {
    add(finding.path, { id: finding.id, line: finding.line, finding, said: notes.filter(({ findingId }) => findingId === finding.id).map(said) });
  }
  const at = (path: string, line: number): Thread => {
    const id = `${path}:${line}`;
    const known = threads.get(path)?.find((one) => one.id === id);
    if (known) return known;
    const thread: Thread = { id, line, said: [] };
    add(path, thread);
    return thread;
  };
  for (const note of notes) if (note.path && !note.findingId) at(note.path, note.line).said.push(said(note));
  for (const id in drafts) {
    const [, path, line] = id.match(/^(.+):(\d+)$/) ?? [];
    if (path) at(path, Number(line));
  }
  return threads;
}

/** The files of these commits, or of the whole change if there are none. */
export const filesIn = (change: Change, commits: readonly { diff: string }[]): FilePatch[] => (commits.length > 0 ? joined(commits.map(({ diff }) => diff)) : filesOf(change.diff));

/** `at` is the address of the page that this is on. */
export function readingOf(at: string, change: Change, db: Db, now: number, review: Used<typeof Review>, router: Used<typeof Router>, picked: readonly string[] = []) {
  const { state: s, actions: a } = review;
  const commits = db.commits.by("byChange", change.id).toSorted((one, other) => one.order - other.order);
  const some = commits.filter(({ id }) => picked.includes(id));
  const files = filesIn(change, some);
  const threads = threadsOf(change, db, s.drafts);
  const read = new Set(db.reads.by("byChange", change.id).map(({ what }) => what));
  const top = s.where === at ? s.top : 0;
  const isOpen = (id: string) => s.open[id] ?? (!id.startsWith("cut:") && (s.commented || ![...threads.values()].some((list) => list.some((one) => one.id === id && one.finding?.resolved))));
  const hands: Hands = {
    toggle: (id, open) => a.toggle({ id, open }),
    goTo: ({ path, line }, from) => {
      a.goTo({ path, line, from: from?.path ?? "", fromLine: from?.line ?? 0 });
      router.actions.push({ path: pathOf(change.id, "Diff") });
    },
    read: (what, on) => a.setRead({ changeId: change.id, what, on }),
    draft: (id, text) => a.draft({ id, text }),
    closeDraft: (id) => a.closeDraft({ id }),
    send: (draft, path, line, findingId) => a.note({ changeId: change.id, draft, path, line, findingId }),
    edit: (id) => a.show({ panel: id }),
  };
  const back: Place = { path: s.back, line: s.backLine };

  /** A card, and how tall it is about to be. `y` is where it starts. */
  function card(file: FilePatch, y: number): { props: CardProps; height: number } {
    const { path } = file;
    const folded = !(s.open[cardId(path)] ?? !(read.has(path) || (s.small && isGenerated(path)) || file.isGone));
    const tests = s.preview && groupOf(path) === "Tests" && !s.commented && !s.open[`source:${path}`] ? testsIn(file) : [];
    const cut: Cut = { threads: threads.get(path) ?? [], opened: s.open, onlyThreads: s.commented, target: s.at === path ? s.line : 0, split: s.split };
    const bands = folded || tests.length > 0 ? [] : bandsOf(file, cut);
    const look = { now, split: s.split, wrap: s.wrap, names: s.names, counts: s.counts, edit: s.panel };
    const inside = tests.length > 0 ? tests.length * 28 + 8 : bands.reduce((sum, band) => sum + heightOf(band, look, isOpen), 0);
    return {
      height: folded ? TOP + 2 : TOP + 8 + inside,
      props: {
        id: cardId(path), lineId: lineId(path), file, files, bands, tests: tests.length > 0 ? tests : undefined, folded, isRead: read.has(path), actions: fileItems(file, folded, review), target: cut.target, back,
        look, isOpen, drafts: s.drafts, top: y, near: (from, to) => to > top - ABOVE && from < top + BELOW, hands,
      },
    };
  }
  /** Only says so when another file is at the top, when more code has to be drawn, and at the start of the page. */
  function onScroll(tops: readonly { path: string; y: number }[]) {
    return (y: number) => {
      if (Math.abs(y - top) > 500 || y < START !== top < START || atTop(tops, y) !== atTop(tops, top)) a.scroll({ where: at, top: y });
    };
  }
  /** The file that someone just went to while it shows, or else the one at the top. */
  function currentOf(tops: readonly { path: string; y: number }[]): string {
    const picked = tops.find(({ path }) => path === s.at);
    return picked && picked.y > top && picked.y < top + SEEN ? picked.path : (atTop(tops, top) ?? tops[0]?.path ?? "");
  }
  return { files, commits, threads, read, top, hands, card, onScroll, currentOf };
}
const atTop = (tops: readonly { path: string; y: number }[], top: number) => tops.findLast(({ y }) => y <= top + 40)?.path;
