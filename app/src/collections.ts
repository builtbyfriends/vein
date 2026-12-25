// The tables that the hub and the app share. The hub fills these from Git, from each repo's vein-server, and from
// what agents send.
import { choice, collection, flag, list, number, record, text } from "doomed";

export const CHANGE_STATES = [
  "admitted",
  "verified",
  "quarantined",
  "fixing",
  "re_queued",
  "needs_hil",
  "waiting",
  "abandoned",
  "fix_forward",
  "rejected",
  // These two never got to a vein-server. The hub holds them until a person decides.
  "proposed",
  "approved",
  // Only Git knows these: what got to trunk without Vein, and a branch that didn't yet.
  "merged",
  "branch",
] as const;
export type ChangeState = (typeof CHANGE_STATES)[number];

export const TASK_STATUSES = ["open", "working", "done", "closed"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** An agent asked, a change can't be undone, or automatic fixing ran out of attempts. */
export const DECISION_KINDS = ["question", "approval", "escalation"] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

export const Repo = collection("repos", {
  description: text(),
  trunk: text("main"),
  headSha: text(),
  cloneUrl: text(),
  engineOnline: flag(true),
  /** Something else runs its vein-server, and the hub only looks. */
  readOnly: flag(),
  /** What went wrong the last time that the hub read this repo. */
  problem: text(),
  /** What keeps it from being the same as where it came from, such as GitHub. */
  upstream: text(),
});

export const Domain = collection(
  "domains",
  { repo: text(), name: text(), lkgrSha: text(), pending: number(0), broken: number(0) },
  { indexes: { byRepo: ["repo"] } },
);

/** All file names of a repo, one on each line. The contents only come when someone opens a file. */
export const Tree = collection("trees", { sha: text(), paths: text(), more: number(0) });

export const File = collection("files", { repo: text(), path: text(), sha: text(), content: text(), note: text() });

export const Change = collection(
  "changes",
  {
    repo: text(),
    domain: text(),
    title: text(),
    /** What the agent wrote under the title. */
    body: text(),
    state: choice(CHANGE_STATES, "admitted"),
    agent: text(),
    author: text(),
    taskId: text(),
    commitSha: text(),
    irreversible: flag(false),
    entangled: flag(false),
    diverged: flag(false),
    attempts: number(0),
    maxAttempts: number(3),
    landedAt: number(0),
    /** The Git branch that it was made on, if there was one. */
    branch: text(),
    /** When the work on it began, or 0 if nobody knows. */
    startedAt: number(0),
    /** The hub only reads its code from Git once someone opens it. */
    unread: flag(false),
    added: number(0),
    removed: number(0),
    files: number(0),
    diff: text(),
    transcript: text(),
  },
  { indexes: { byRepo: ["repo"], byTask: ["taskId"] } },
);

/** What a proposed change or a branch is made of. One that landed through Vein is a single commit. */
export const Commit = collection(
  "commits",
  { changeId: text(), order: number(0), sha: text(), title: text(), at: number(0), diff: text() },
  { indexes: { byChange: ["changeId"] } },
);

export const PRIORITIES = ["P0", "P1", "P2", "P3"] as const;

/** A problem that an agent found in a change. */
export const Finding = collection(
  "findings",
  {
    changeId: text(),
    by: text(),
    at: number(0),
    path: text(),
    /** In the new file, from `start` to `line`. */
    start: number(0),
    line: number(0),
    priority: choice(PRIORITIES, "P2"),
    title: text(),
    body: text(),
    resolved: flag(false),
  },
  { indexes: { byChange: ["changeId"] } },
);

/** What people and agents say about a change. Without a path, it is about the whole change. */
export const Note = collection(
  "notes",
  { changeId: text(), by: text(), at: number(0), path: text(), line: number(0), findingId: text(), text: text() },
  { indexes: { byChange: ["changeId"] } },
);

/** The order that an agent suggests to read a change in. */
export const Chapter = collection(
  "chapters",
  { changeId: text(), order: number(0), title: text(), text: text(), files: list(text()) },
  { indexes: { byChange: ["changeId"] } },
);

/** A file or a chapter that a person has read. */
export const Read = collection("reads", { changeId: text(), what: text() }, { indexes: { byChange: ["changeId"] } });

export const Check = collection(
  "checks",
  {
    changeId: text(),
    /** Its place among the change's checks, from the first that ran. */
    order: number(0),
    name: text(),
    command: text(),
    /** Ran on the hub's own trusted computer, and not on the agent's. */
    central: flag(false),
    exitCode: number(0),
    durationMs: number(0),
    runner: text(),
    log: text(),
  },
  { indexes: { byChange: ["changeId"] } },
);

export const Task = collection(
  "tasks",
  {
    repo: text(),
    title: text(),
    body: text(),
    status: choice(TASK_STATUSES, "open"),
    agent: text(),
    createdBy: text(),
    createdAt: number(0),
    updatedAt: number(0),
  },
  { indexes: { byRepo: ["repo"] } },
);

export const Decision = collection(
  "decisions",
  {
    kind: choice(DECISION_KINDS, "question"),
    repo: text(),
    taskId: text(),
    changeId: text(),
    agent: text(),
    question: text(),
    context: text(),
    /** What an approval would let land. Other changes have theirs in `changes`. */
    diff: text(),
    options: list(record({ label: text(), consequence: text() })),
    /** The index of the option that the agent would pick, or -1. */
    recommended: number(-1),
    status: choice(["open", "answered", "withdrawn"] as const, "open"),
    /** The index of the option that was picked, or -1 for an answer in someone's own words. */
    choice: number(-1),
    answer: text(),
    note: text(),
    askedAt: number(0),
    answeredAt: number(0),
  },
  { indexes: { byStatus: ["status"], byTask: ["taskId"], byChange: ["changeId"] } },
);

export const Agent = collection("agents", {
  doing: text(),
  lastSeenAt: number(0),
  revoked: flag(false),
});

/** One row, "hub", about the hub itself. `signOutUrl` is empty when people sign in with the key. */
export const Place = collection("places", { signOutUrl: text() });

export const Event = collection(
  "events",
  {
    at: number(0),
    repo: text(),
    taskId: text(),
    changeId: text(),
    actor: text(),
    /** Reads on after the actor's name, such as "claimed this". */
    text: text(),
    /** What someone wrote, in full. */
    body: text(),
  },
  { indexes: { byTask: ["taskId"], byChange: ["changeId"] } },
);
