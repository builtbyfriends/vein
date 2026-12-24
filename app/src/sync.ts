// What the hub shares with every open window. The hub fills these from Git, from each repo's vein-server, and from
// what agents send. People only write through the mutators at the end.
import { choice, collection, defineSync, flag, list, number, record, text } from "doomed";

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
] as const;
export type ChangeState = (typeof CHANGE_STATES)[number];

export const TASK_STATUSES = ["open", "working", "done", "closed"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** An agent asked, a change can't be undone, or automatic fixing ran out of attempts. */
export const DECISION_KINDS = ["question", "approval", "escalation"] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

const Repo = collection("repos", {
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

const Domain = collection(
  "domains",
  { repo: text(), name: text(), lkgrSha: text(), pending: number(0), broken: number(0) },
  { indexes: { byRepo: ["repo"] } },
);

/** All file names of a repo, one on each line. The contents only come when someone opens a file. */
const Tree = collection("trees", { sha: text(), paths: text(), more: number(0) });

const File = collection("files", { repo: text(), path: text(), sha: text(), content: text(), note: text() });

const Change = collection(
  "changes",
  {
    repo: text(),
    domain: text(),
    title: text(),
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
    added: number(0),
    removed: number(0),
    files: number(0),
    diff: text(),
    transcript: text(),
  },
  { indexes: { byRepo: ["repo"], byTask: ["taskId"] } },
);

const Check = collection(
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

const Task = collection(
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

const Decision = collection(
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

const Agent = collection("agents", {
  doing: text(),
  lastSeenAt: number(0),
  revoked: flag(false),
});

const Event = collection(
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

export const sync = defineSync({
  collections: {
    repos: Repo,
    domains: Domain,
    trees: Tree,
    files: File,
    changes: Change,
    checks: Check,
    tasks: Task,
    decisions: Decision,
    agents: Agent,
    events: Event,
  },
  mutators: {
    /** `choice` is -1 for an answer in someone's own words, which is then in `note`. */
    answer: {
      input: { decisionId: text(), choice: number(-1), note: text() },
      run: (tx, { decisionId, choice: picked, note }, { now, actor }) => {
        const decision = tx.decisions.get(decisionId);
        if (!decision || decision.status !== "open") return;
        const answer = decision.options[picked]?.label ?? note;
        if (!answer.trim()) return;
        tx.decisions.patch(decisionId, { status: "answered", choice: decision.options[picked] ? picked : -1, answer, note, answeredAt: now });
        tx.events.put({
          id: `${decisionId}:${now}`,
          at: now,
          repo: decision.repo,
          taskId: decision.taskId,
          changeId: decision.changeId,
          actor: actor ?? "You",
          text: decision.options[picked] ? `answered “${answer}”` : "answered",
          body: note,
        });
      },
    },
    createTask: {
      input: { id: text(), repo: text(), title: text(), body: text() },
      run: (tx, { id, repo, title, body }, { now, actor }) => {
        if (!tx.repos.has(repo) || !title.trim() || tx.tasks.has(id)) return;
        const by = actor ?? "You";
        tx.tasks.put({ id, repo, title: title.trim(), body: body.trim(), status: "open", agent: "", createdBy: by, createdAt: now, updatedAt: now });
        tx.events.put({ id: `${id}:created`, at: now, repo, taskId: id, changeId: "", actor: by, text: "opened this task", body: "" });
      },
    },
    comment: {
      input: { id: text(), taskId: text(), body: text() },
      run: (tx, { id, taskId, body }, { now, actor }) => {
        const task = tx.tasks.get(taskId);
        if (!task || !body.trim()) return;
        tx.tasks.patch(taskId, { updatedAt: now });
        tx.events.put({ id, at: now, repo: task.repo, taskId, changeId: "", actor: actor ?? "You", text: "wrote", body: body.trim() });
      },
    },
    /** An agent that has the task loses it. A closed task still names who had it last. */
    setTaskOpen: {
      input: { taskId: text(), open: flag() },
      run: (tx, { taskId, open }, { now, actor }) => {
        const task = tx.tasks.get(taskId);
        if (!task || (task.status === "closed" || task.status === "done") !== open) return;
        tx.tasks.patch(taskId, { status: open ? "open" : "closed", agent: open ? "" : task.agent, updatedAt: now });
        tx.events.put({
          id: `${taskId}:${now}:${open ? "reopened" : "closed"}`,
          at: now,
          repo: task.repo,
          taskId,
          changeId: "",
          actor: actor ?? "You",
          text: open ? "reopened this task" : "closed this task",
          body: "",
        });
      },
    },
    /** For a change that is parked. The hub passes this on to the repo's vein-server. */
    unpark: {
      input: { changeId: text(), drop: flag() },
      run: (tx, { changeId, drop }, { now, actor }) => {
        const change = tx.changes.get(changeId);
        if (change?.state !== "waiting") return;
        tx.changes.patch(changeId, { state: drop ? "abandoned" : "quarantined" });
        tx.events.put({
          id: `${changeId}:${now}:unpark`,
          at: now,
          repo: change.repo,
          taskId: change.taskId,
          changeId,
          actor: actor ?? "You",
          text: drop ? "dropped this change" : "sent this change back to be fixed",
          body: "",
        });
      },
    },
    /** Only the hub can read the file. Until it does, there is a note. */
    openFile: {
      input: { repo: text(), path: text() },
      run: (tx, { repo, path }) => {
        const id = `${repo}:${path}`;
        if (!tx.repos.has(repo) || tx.files.has(id)) return;
        tx.files.put({ id, repo, path, sha: "", content: "", note: "Opening…" });
      },
    },
    revokeAgent: {
      input: { name: text() },
      run: (tx, { name }, { now, actor }) => {
        if (!tx.agents.has(name)) return;
        tx.agents.patch(name, { revoked: true, doing: "" });
        // Its tasks go back, so that another agent can finish them.
        for (const task of tx.tasks.all()) {
          if (task.agent !== name || task.status !== "working") continue;
          tx.tasks.patch(task.id, { status: "open", agent: "", updatedAt: now });
          tx.events.put({ id: `${task.id}:${now}:revoked`, at: now, repo: task.repo, taskId: task.id, changeId: "", actor: actor ?? "You", text: `took this task from ${name}`, body: "" });
        }
      },
    },
    /** Reads every repo again now. The hub also sends its own changes to open windows through this. */
    refresh: { input: {}, run: () => {} },
  },
});
