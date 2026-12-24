// What a person set and opened while they read a change. The pages that show it are in their own files.
import { choice, feature, flag, list, map, matchPath, number, text } from "doomed";
import { sync } from "./sync";

export const TABS = ["Overview", "Guide", "Diff"] as const;
export type Tab = (typeof TABS)[number];
export const SWITCHES = ["split", "names", "wrap", "counts", "flat", "ungrouped", "small", "preview", "hide", "files", "agent", "commented", "side", "oldest"] as const;
export type Switch = (typeof SWITCHES)[number];

export const pathOf = (id: string, tab: Tab) => `/changes/${id}${tab === "Overview" ? "" : `/${tab.toLowerCase()}`}`;

/** The change that is open, and the page of it. */
export function openChange(path: string): { id: string; tab: Tab } | undefined {
  const tab = TABS.find((one) => matchPath(pathOf(":id", one), path));
  return tab && { id: matchPath(pathOf(":id", tab), path)!.params.id!, tab };
}
export const cardId = (path: string) => `file:${path}`;
export const lineId = (path: string) => `line:${path}`;

export const Review = feature("review", {
  sync,
  state: {
    split: flag(false),
    /** Underlines the names that the change defines. */
    names: flag(true),
    wrap: flag(false),
    counts: flag(true),
    flat: flag(false),
    ungrouped: flag(false),
    /** Folds the files that a program wrote. */
    small: flag(true),
    /** Lists what tests check, instead of their code. */
    preview: flag(true),
    hide: flag(false),
    files: flag(true),
    agent: flag(false),
    commented: flag(false),
    /** The list of reviews beside the page. */
    side: flag(true),
    /** The commits to show, or none for all of them. */
    commits: list(text()),
    /** What someone opened or closed, over how it starts. */
    open: map(flag()),
    drafts: map(text()),
    find: text(),
    /** Only lists the changes of this repository. */
    repo: text(),
    /** How far the page is scrolled, and which page that is. */
    top: number(0),
    where: text(),
    /** The line that someone went to, and where they came from. */
    at: text(),
    line: number(0),
    back: text(),
    backLine: number(0),
    focus: text(),
    menu: text(),
    /** The menu that a press outside just closed. That press can be on its own button, which must not open it again. */
    shut: text(),
    shutAt: number(0),
    oldest: flag(false),
    stars: list(text()),
    error: text(),
  },
  actions: {
    flip: {
      input: { what: choice(SWITCHES) },
      run: (s, { what }) => {
        s[what] = !s[what];
      },
    },
    toggle: {
      input: { id: text(), open: flag() },
      run: (s, { id, open }) => {
        s.open[id] = open;
      },
    },
    draft: {
      input: { id: text(), text: text() },
      run: (s, { id, text }) => {
        s.drafts[id] = text;
      },
    },
    closeDraft: {
      input: { id: text() },
      run: (s, { id }) => {
        delete s.drafts[id];
      },
    },
    find: {
      input: { find: text() },
      run: (s, { find }) => {
        s.find = find;
      },
    },
    scroll: {
      input: { where: text(), top: number(0) },
      run: (s, { where, top }) => {
        s.where = where;
        s.top = top;
      },
    },
    goTo: {
      input: { path: text(), line: number(0), from: text(), fromLine: number(0) },
      run: (s, { path, line, from, fromLine }) => {
        s.at = path;
        s.line = line;
        s.back = from;
        s.backLine = fromLine;
        s.commented = false;
        s.commits = [];
        s.menu = "";
        s.open[cardId(path)] = true;
        if (line) s.open[`source:${path}`] = true;
        s.focus = line ? lineId(path) : cardId(path);
      },
    },
    /** Goes to a file in this page, and keeps what it shows. */
    pickFile: {
      input: { path: text() },
      run: (s, { path }) => {
        if (s.at !== path) s.line = 0;
        s.at = path;
        s.focus = cardId(path);
      },
    },
    menu: {
      input: { id: text() },
      run: (s, { id }, { now }) => {
        s.menu = s.menu === id || (s.shut === id && now - s.shutAt < 500) ? "" : id;
        s.shut = "";
      },
    },
    shut: {
      run: (s, _, { now }) => {
        s.shut = s.menu;
        s.shutAt = now;
        s.menu = "";
      },
    },
    /** Marks everything in the guide as read, or as not read. */
    readAll: {
      input: { changeId: text(), on: flag() },
      run: (s, { changeId, on }, { db, mutate }) => {
        for (const chapter of db.chapters.by("byChange", changeId)) {
          for (const what of [chapter.id, ...chapter.files]) {
            mutate.setRead({ changeId, what, on });
            delete s.open[cardId(what)];
          }
        }
        s.menu = "";
      },
    },
    pickCommit: {
      input: { id: text() },
      run: (s, { id }) => {
        s.commits = id ? (s.commits.includes(id) ? s.commits.filter((one) => one !== id) : [...s.commits, id]) : [];
      },
    },
    pickRepo: {
      input: { repo: text() },
      run: (s, { repo }) => {
        s.repo = repo;
        s.menu = "";
      },
    },
    star: {
      input: { id: text() },
      run: (s, { id }) => {
        s.stars = s.stars.includes(id) ? s.stars.filter((one) => one !== id) : [...s.stars, id];
        s.menu = "";
      },
    },
    copy: {
      input: { text: text() },
      run: (s, { text }, { ui }) => {
        ui.copy(text);
        s.menu = "";
      },
    },
    setRead: {
      input: { changeId: text(), what: text(), on: flag() },
      run: (s, { changeId, what, on }, { mutate }) => {
        mutate.setRead({ changeId, what, on });
        delete s.open[cardId(what)];
      },
    },
    note: {
      input: { changeId: text(), draft: text(), path: text(), line: number(0), findingId: text() },
      run: (s, { changeId, draft, path, line, findingId }, { mutate, uid }) => {
        const said = (s.drafts[draft] ?? "").trim();
        if (!said) return;
        mutate.note({ id: uid(), changeId, path, line, findingId, text: said });
        delete s.drafts[draft];
      },
    },
    makeTask: {
      input: { changeId: text() },
      run: (s, { changeId }, { db, mutate, uid }) => {
        const change = db.changes.get(changeId);
        if (!change || change.taskId) return;
        const id = uid();
        mutate.createTask({ id, repo: change.repo, title: change.title, body: "" });
        mutate.linkTask({ changeId, taskId: id });
        s.menu = "";
      },
    },
    linkTask: {
      input: { changeId: text(), taskId: text() },
      run: (s, { changeId, taskId }, { mutate }) => {
        mutate.linkTask({ changeId, taskId });
        s.menu = "";
      },
    },
    answer: {
      input: { decisionId: text(), choice: number(0) },
      run: (s, { decisionId, choice }, { mutate }) => {
        s.error = "";
        s.menu = "";
        mutate.answer({ decisionId, choice, note: "" });
      },
    },
    unpark: {
      input: { id: text(), drop: flag() },
      run: (s, { id, drop }, { mutate }) => {
        s.error = "";
        s.menu = "";
        mutate.unpark({ changeId: id, drop });
      },
    },
  },
  timers: {
    /** Waits until the line or the file is on the page. */
    focus: {
      every: (s) => (s.focus ? 60 : null),
      run: (s, { ui }) => {
        ui.focus(s.focus);
        s.focus = "";
      },
    },
  },
  onRejected: (s, { name, error }) => {
    if (name === "answer" || name === "unpark" || name === "note") s.error = error;
  },
  view: () => null,
});
