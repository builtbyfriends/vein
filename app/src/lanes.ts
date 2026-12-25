// The history of one repository as lines: trunk, and a lane for each piece of work that left it, newest first.
import { sectionOf } from "./components/words";
import type { Change, Db } from "./rows";

/** Rows of the log to start with. */
export const FIRST = 80;
const MOST_COLUMNS = 7;
/** Work that got something new this recently is going on now. */
const RECENT_MS = 30 * 60_000;

export type RowKind = "waiting" | "now" | "started" | "pushed" | "merged" | "ended" | "said";

export interface Lane {
  id: string;
  title: string;
  /** Which of the lane colors it has. */
  color: number;
  column: number;
  /** The rows that it goes through. */
  top: number;
  bottom: number;
  /** Above this row nothing happened on it yet, so the line is dashed. */
  latest: number;
  /** Its start is among the rows, so it leaves trunk there. */
  starts: boolean;
  ends: "merged" | "waiting" | "dropped" | "open";
  live: boolean;
}

export interface LogRow {
  id: string;
  kind: RowKind;
  at: number;
  title: string;
  who: string;
  /** What happened, in a word or two. */
  said: string;
  /** Commits or news of the same lane that came right before it. */
  more: number;
  path: string;
  lane?: Lane;
}

export interface History {
  rows: LogRow[];
  /** Agents that work on something now. */
  working: { name: string; color: number }[];
  /** How many older rows there are. */
  older: number;
}

interface Work {
  id: string;
  title: string;
  who: string;
  path: string;
  from: number;
  /** When it got to trunk or was dropped, or 0 while it is open. */
  to: number;
  dropped: boolean;
  waits: boolean;
  busy: boolean;
}
type Draft = Omit<LogRow, "lane"> & { work?: Work };

const WAITS: readonly Change["state"][] = ["needs_hil", "proposed", "approved", "fix_forward"];
/** What someone can do about it. */
const ASKS: Partial<Record<Change["state"], string>> = { needs_hil: "Answer", fix_forward: "Look", approved: "Ready" };
const ON_TRUNK: readonly Change["state"][] = ["verified", "merged", "admitted", "re_queued", "fix_forward"];
const BUSY: readonly Change["state"][] = ["fixing", "approved"];

/** What the log calls things that the hub writes down. The ones that a line already shows are empty. */
const SAID: readonly (readonly [start: string, said: string])[] = [
  ["claimed this task", ""],
  ["landed a change", ""],
  ["opened this task", ""],
  ["ran the central checks, and they passed", ""],
  ["put the fix on trunk", "Fixed"],
  ["took it off trunk", "Sent back"],
  ["sent this change back", "Sent back"],
  ["sent it to an agent", "Being fixed"],
  ["holds releases", "Broke trunk"],
  ["ran out of", "Needs you"],
  ["asked", "Asked"],
  ["answered", "Answered"],
  ["parked", "Parked"],
  ["dropped", ""],
  ["closed it for good", ""],
  ["finished", "Finished"],
  ["gave this task back", "Gave back"],
  ["wrote", "Wrote"],
];
const saidOf = (text: string) => SAID.find(([start]) => text.startsWith(start))?.[1] ?? "Noted";

/** The repository where something happened last. */
export function latestRepo(db: Db): string {
  const latest = db.changes.all().reduce<Change | undefined>((best, one) => (!best || one.landedAt > best.landedAt ? one : best), undefined);
  return latest?.repo ?? db.repos.all()[0]?.id ?? "";
}

export function historyOf(db: Db, repo: string, now: number, most: number): History {
  const waiting: Draft[] = [];
  const log: Draft[] = [];
  const works: Work[] = [];
  const byChange = new Map<string, Work>();
  const byTask = new Map<string, Work>();
  const events = db.events.all().filter((event) => event.repo === repo);
  const claims = new Map(events.filter(({ text }) => text === "claimed this task").map(({ taskId, at }) => [taskId, at]));

  for (const change of db.changes.by("byRepo", repo)) {
    const { id, state, title, agent, landedAt, taskId } = change;
    const path = `/changes/${id}`;
    const commits = db.commits.by("byChange", id).toSorted((one, other) => one.at - other.at);
    const onTrunk = ON_TRUNK.includes(state);
    const dropped = sectionOf[state] === "Closed";
    const from = change.startedAt || commits[0]?.at || claims.get(taskId) || landedAt;
    const work: Work = { id, title, who: agent, path, from, to: onTrunk || dropped ? landedAt : 0, dropped, waits: WAITS.includes(state) && !onTrunk, busy: BUSY.includes(state) };
    byChange.set(id, work);
    // Something that got to trunk in one step has no lane of its own.
    const hasLane = !onTrunk || from < landedAt;
    if (hasLane) {
      works.push(work);
      if (taskId) byTask.set(taskId, work);
      const [first, ...others] = commits;
      // A branch usually has the name of its first commit, and once is enough.
      const isSame = first?.title === title && first.at <= from;
      log.push({ id: `${id}:start`, kind: "started", at: from, title, who: agent, said: "Started", more: 0, path, work });
      for (const commit of isSame ? others : commits) log.push({ id: commit.id, kind: "pushed", at: commit.at, title: commit.title, who: agent, said: "Pushed", more: 0, path, work });
    }
    if (onTrunk) log.push({ id: `${id}:merged`, kind: "merged", at: landedAt, title, who: agent, said: state === "admitted" || state === "re_queued" ? "Checking" : "Merged", more: 0, path, work: hasLane ? work : undefined });
    if (dropped) log.push({ id: `${id}:ended`, kind: "ended", at: landedAt, title, who: agent, said: state === "rejected" ? "Refused" : "Dropped", more: 0, path, work });
    if (WAITS.includes(state)) waiting.push({ id: `${id}:waiting`, kind: "waiting", at: landedAt, title, who: agent, said: ASKS[state] ?? "Review", more: 0, path, work: work.waits ? work : undefined });
  }

  for (const task of db.tasks.by("byRepo", repo)) {
    if (task.status !== "working" || byTask.has(task.id)) continue;
    const work: Work = { id: task.id, title: task.title, who: task.agent, path: `/tasks/${task.id}`, from: claims.get(task.id) ?? task.updatedAt, to: 0, dropped: false, waits: false, busy: true };
    works.push(work);
    byTask.set(task.id, work);
    log.push({ id: `${task.id}:start`, kind: "started", at: work.from, title: task.title, who: task.agent, said: "Started", more: 0, path: work.path, work });
  }

  for (const decision of db.decisions.by("byStatus", "open")) {
    if (decision.repo !== repo || decision.changeId) continue;
    const work = byTask.get(decision.taskId);
    if (work) work.waits = true;
    waiting.push({ id: `${decision.id}:waiting`, kind: "waiting", at: decision.askedAt, title: decision.question, who: decision.agent, said: "Answer", more: 0, path: "/inbox", work });
  }

  for (const { id, at, text, body, actor, changeId, taskId } of events) {
    const said = saidOf(text);
    const work = byChange.get(changeId) ?? byTask.get(taskId);
    if (!said) continue;
    const title = (changeId ? "" : body.split("\n")[0]) || work?.title || db.tasks.get(taskId)?.title || text;
    log.push({ id, kind: "said", at, title, who: actor, said, more: 0, path: work?.path ?? (taskId ? `/tasks/${taskId}` : "/inbox"), work: work && works.includes(work) ? work : undefined });
  }

  // At the same moment, what ends a lane is above what starts it.
  const order: readonly RowKind[] = ["merged", "ended", "said", "pushed", "started"];
  log.sort((one, other) => other.at - one.at || order.indexOf(one.kind) - order.indexOf(other.kind));
  const joined: Draft[] = [];
  for (const row of log) {
    const above = joined[joined.length - 1];
    const isAlike = above?.kind === row.kind && row.work && above.work === row.work;
    if (isAlike && (row.kind === "pushed" || row.kind === "said")) above.more++;
    else joined.push(row);
  }
  waiting.sort((one, other) => one.at - other.at);

  const all: Draft[] = [...waiting, { id: "now", kind: "now", at: now, title: "", who: "", said: "", more: 0, path: "" }, ...joined.slice(0, most)];
  const lanes = lanesOf(works, all, now);
  const working = new Map<string, number>();
  for (const { id, who } of works) {
    const lane = lanes.get(id);
    if (lane?.live && who && !working.has(who)) working.set(who, lane.color);
  }
  return {
    rows: all.map(({ work, ...row }) => ({ ...row, lane: work && lanes.get(work.id) })),
    working: [...working].map(([name, color]) => ({ name, color })),
    older: Math.max(0, joined.length - most),
  };
}

function lanesOf(works: Work[], rows: Draft[], now: number): Map<string, Lane> {
  const at = rows.findIndex(({ kind }) => kind === "now");
  const colors = new Map(works.toSorted((one, other) => one.from - other.from).map(({ id }, index) => [id, index]));
  const lanes = works.flatMap((work): Lane[] => {
    const its = rows.flatMap((row, index) => (row.work === work ? [index] : []));
    const inLog = its.filter((index) => index > at);
    const starts = inLog.some((index) => rows[index]!.kind === "started");
    const end = inLog.find((index) => rows[index]!.kind === "merged" || rows[index]!.kind === "ended");
    // It got to trunk before the oldest row.
    if (work.to && end === undefined) return [];
    const isLive = !work.to && (work.busy || now - (rows[inLog[0] ?? -1]?.at ?? 0) < RECENT_MS);
    return [{
      id: work.id, title: work.title, color: colors.get(work.id)!, column: 0,
      top: end ?? (work.waits ? its[0]! : at),
      bottom: starts ? inLog.at(-1)! : rows.length - 1,
      latest: end ?? inLog[0] ?? rows.length,
      starts, live: isLive,
      ends: work.to ? (work.dropped ? "dropped" : "merged") : work.waits ? "waiting" : "open",
    }];
  });
  lanes.sort((one, other) => one.top - other.top || one.bottom - other.bottom);
  const free: number[] = [];
  const kept = new Map<string, Lane>();
  for (const lane of lanes) {
    let column = free.findIndex((bottom) => bottom < lane.top);
    if (column < 0) column = free.length;
    // There is no room to draw more. Its rows are still there, on trunk.
    if (column >= MOST_COLUMNS) continue;
    free[column] = lane.bottom;
    lane.column = column;
    kept.set(lane.id, lane);
  }
  return kept;
}
