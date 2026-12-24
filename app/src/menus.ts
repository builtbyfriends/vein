// What the menus of the review pages have in them.
import type { MenuItem, Used } from "doomed";
import { clipped } from "./components/edits";
import { groupOf, type FilePatch } from "./components/patch";
import { changeLook } from "./components/words";
import { factsOf } from "./facts";
import { cardId, openChange, type Review } from "./review";
import type { Router } from "./router";
import type { Change, Db } from "./rows";

type Reviewing = Used<typeof Review>;
type Routing = Used<typeof Router>;

/** Groups with a line between them. */
const grouped = (...groups: (MenuItem | false | undefined)[][]): MenuItem[] =>
  groups
    .map((group) => group.filter((item) => !!item))
    .filter((group) => group.length > 0)
    .flatMap((group, index) => (index > 0 ? [{ divider: true }, ...group] : group));

export function historyItems(db: Db, { state, actions }: Routing): MenuItem[] {
  const seen = [...new Set(state.history.toReversed())];
  const taskNamed = (path: string) => {
    const title = db.tasks.get(path.replace("/tasks/", ""))?.title;
    return title && `Task: ${title}`;
  };
  const nameOf = (path: string) => db.changes.get(openChange(path)?.id ?? "")?.title ?? taskNamed(path) ?? { "/": "Inbox", "/tasks": "Tasks", "/changes": "Reviews", "/agents": "Agents" }[path] ?? path.replace("/code/", "");
  // The tabs of a change are one page here.
  const pageOf = (path: string) => openChange(path)?.id ?? path;
  return seen
    .filter((path, index) => seen.findIndex((one) => pageOf(one) === pageOf(path)) === index)
    .slice(0, 12)
    .map((path) => ({ id: path, icon: openChange(path) ? "change" : "page", label: clipped(nameOf(path), 38), onSelect: () => actions.push({ path }) }));
}

export function repoItems(db: Db, { state, actions }: Reviewing): MenuItem[] {
  const item = (repo: string, label: string): MenuItem => ({ id: repo || "all", icon: "folder", label, checked: state.repo === repo, onSelect: () => actions.pickRepo({ repo }) });
  return grouped([item("", "All repositories")], db.repos.all().map(({ id }) => item(id, id)));
}

/** The tasks that a change can belong to. */
export function taskItems(change: Change, db: Db, { actions }: Reviewing): MenuItem[] {
  const tasks = db.tasks.by("byRepo", change.repo).filter((task) => task.id !== change.taskId).toSorted((one, other) => other.updatedAt - one.updatedAt).slice(0, 12);
  return grouped(
    [
      change.taskId
        ? { id: "unlink", icon: "close", label: "Unlink the task", onSelect: () => actions.linkTask({ changeId: change.id, taskId: "" }) }
        : { id: "create", icon: "spark", label: "Create a task", onSelect: () => actions.makeTask({ changeId: change.id }) },
    ],
    tasks.map((task) => ({ id: task.id, icon: "board", label: clipped(task.title, 38), onSelect: () => actions.linkTask({ changeId: change.id, taskId: task.id }) })),
  );
}

export const guideItems = (changeId: string, { actions }: Reviewing): MenuItem[] => [
  { id: "read", icon: "statusDone", label: "Mark all as reviewed", onSelect: () => actions.readAll({ changeId, on: true }) },
  { id: "unread", icon: "close", label: "Clear reviewed", onSelect: () => actions.readAll({ changeId, on: false }) },
];

export function fileItems(file: FilePatch, folded: boolean, { state, actions }: Reviewing): MenuItem[] {
  const { path } = file;
  const source = `source:${path}`;
  const lines = () => file.hunks.flatMap(({ lines }) => lines.filter(({ now }) => now > 0).map(({ text }) => text)).join("\n");
  return grouped(
    [
      { id: "fold", icon: folded ? "down" : "up", label: folded ? "Unfold" : "Fold", onSelect: () => actions.toggle({ id: cardId(path), open: folded }) },
      groupOf(path) === "Tests" && state.preview && { id: "source", icon: "script", label: state.open[source] ? "Show what the tests check" : "Show the test code", onSelect: () => actions.toggle({ id: source, open: !state.open[source] }) },
    ],
    [
      { id: "path", icon: "copy", label: "Copy path", onSelect: () => actions.copy({ text: path }) },
      { id: "lines", icon: "copy", label: file.isNew ? "Copy file" : "Copy these lines", onSelect: () => actions.copy({ text: lines() }) },
    ],
  );
}

export function copyItems(change: Change, db: Db, { actions }: Reviewing): MenuItem[] {
  const clone = db.repos.get(change.repo)?.cloneUrl ?? "";
  return [
    { id: "link", icon: "link", label: "Copy link", onSelect: () => actions.copy({ text: `${clone.split("/r/")[0]}/changes/${change.id}` }) },
    { id: "clone", icon: "shell", label: "Copy clone command", onSelect: () => actions.copy({ text: `git clone ${clone}` }) },
    { id: "commit", icon: "commit", label: "Copy commit", detail: change.commitSha.slice(0, 7), onSelect: () => actions.copy({ text: change.commitSha }) },
    { id: "title", icon: "page", label: "Copy title", onSelect: () => actions.copy({ text: change.title }) },
  ];
}

export function changeItems(change: Change, db: Db, review: Reviewing, router: Routing): MenuItem[] {
  const { id, taskId } = change;
  const { approval, parked, stuck } = factsOf(change, db);
  const { state, actions } = review;
  const go = (path: string) => () => router.actions.push({ path });
  return grouped(
    [
      { id: "task", icon: "board", label: taskId ? "Open the task" : "Create a task", onSelect: taskId ? go(`/tasks/${taskId}`) : () => actions.makeTask({ changeId: id }) },
      approval && { id: "merge", icon: "change", label: "Squash & merge", onSelect: () => actions.answer({ decisionId: approval.id, choice: 0 }) },
      parked && { id: "back", icon: "change", label: "Send back to be fixed", onSelect: () => actions.unpark({ id, drop: false }) },
      stuck && { id: "inbox", icon: "inbox", label: "Answer in the inbox", onSelect: go("/") },
    ],
    copyItems(change, db, review),
    [{ id: "star", icon: "star", label: state.stars.includes(id) ? "Remove from favorites" : "Favorite", onSelect: () => actions.star({ id }) }],
    [
      approval && { id: "close", icon: "close", label: "Close", color: "danger", detail: "Doesn't merge", onSelect: () => actions.answer({ decisionId: approval.id, choice: 1 }) },
      parked && { id: "drop", icon: "close", label: "Drop it", color: "danger", detail: changeLook.abandoned.label, onSelect: () => actions.unpark({ id, drop: true }) },
    ],
  );
}
