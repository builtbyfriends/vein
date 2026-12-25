// What the hub shares with every open window. People only write through these mutators.
import { defineSync, flag, number, text } from "doomed";
import { Agent, Change, Chapter, Check, Commit, Decision, Domain, Event, File, Finding, Note, Place, Read, Repo, Task, Tree } from "./collections";

export { CHANGE_STATES, DECISION_KINDS, PRIORITIES, TASK_STATUSES } from "./collections";
export type { ChangeState, DecisionKind, TaskStatus } from "./collections";

export const sync = defineSync({
  collections: {
    repos: Repo,
    domains: Domain,
    trees: Tree,
    files: File,
    changes: Change,
    commits: Commit,
    findings: Finding,
    notes: Note,
    chapters: Chapter,
    reads: Read,
    checks: Check,
    tasks: Task,
    decisions: Decision,
    agents: Agent,
    events: Event,
    places: Place,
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
        if (decision.kind === "approval" && tx.changes.get(decision.changeId)?.state === "proposed") {
          tx.changes.patch(decision.changeId, { state: picked === 0 ? "approved" : "rejected" });
        }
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
    note: {
      input: { id: text(), changeId: text(), path: text(), line: number(0), findingId: text(), text: text() },
      run: (tx, { text: said, ...note }, { now, actor }) => {
        if (!tx.changes.has(note.changeId) || !said.trim() || tx.notes.has(note.id)) return;
        tx.notes.put({ ...note, by: actor ?? "You", at: now, text: said.trim() });
      },
    },
    /** `what` is the path of a file, or the id of a chapter. */
    setRead: {
      input: { changeId: text(), what: text(), on: flag() },
      run: (tx, { changeId, what, on }) => {
        const id = `${changeId}:${what}`;
        if (!on) tx.reads.delete(id);
        else if (tx.changes.has(changeId)) tx.reads.put({ id, changeId, what });
      },
    },
    linkTask: {
      input: { changeId: text(), taskId: text() },
      run: (tx, { changeId, taskId }) => {
        const change = tx.changes.get(changeId);
        if (!change || (taskId && tx.tasks.get(taskId)?.repo !== change.repo)) return;
        tx.changes.patch(changeId, { taskId });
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
    /** Only the hub can read the code of a change that is just in Git. */
    openChange: { input: { id: text() }, run: () => {} },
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
