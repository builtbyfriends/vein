// The shared state of the hub: the data that windows see, what people decide, and who is waiting for an answer.
import { createSyncServer, reject, sqliteSyncBackend } from "doomed/server";
import { sync } from "../src/sync";
import { Access } from "./access";
import type { HubConfig, RepoConfig } from "./config";
import { Engine } from "./engine";
import { fileAt } from "./git";
import { codeOf } from "./history";
import { Keys } from "./keys";
import { SharedEngine, SharedServer } from "./shared";
import { join } from "./files";

export type Tx = Parameters<(typeof sync)["mutators"]["refresh"]["run"]>[0];
type Rows<Name extends keyof Tx> = NonNullable<ReturnType<Tx[Name]["get"]>>;
export type Decision = Rows<"decisions">;
export type Change = Rows<"changes">;
export type Task = Rows<"tasks">;

/** The hub's own writes. No key gives anyone this name. */
const HUB = "vein-hub";
const MAX_EVENTS = 3000;
const MAX_FILES = 300;

/** What a person can do with a change that automatic fixing gave up on. The order is what `settle` goes by. */
export const ESCALATION_OPTIONS = [
  { label: "Try again", consequence: "Closes this attempt and opens a new task, with your note and what failed." },
  { label: "Park it", consequence: "Leaves the change where it is until you resume it." },
  { label: "Drop it", consequence: "Closes the change for good. Nobody works on it any more." },
];
export const APPROVAL_OPTIONS = [
  { label: "Let it land", consequence: "The agent can land exactly this edit. A different edit asks you again." },
  { label: "Don't land it", consequence: "The agent is told no, along with your note." },
];

/** The central check that failed last, which is what kept a change off trunk. */
export function lastFailure(checks: readonly Rows<"checks">[], changeId: string): Rows<"checks"> | undefined {
  return checks
    .filter((check) => check.changeId === changeId && check.central && check.exitCode !== 0)
    .sort((a, b) => a.order - b.order)
    .at(-1);
}

export interface NewEvent {
  repo: string;
  taskId?: string;
  changeId?: string;
  actor: string;
  text: string;
  body?: string;
  at?: number;
}

export class Hub {
  readonly engines = new Map<string, Engine>();
  readonly server;
  readonly access: Access | undefined;
  /** Changes whose vein-server is being told what a person decided. Its older state must not win meanwhile. */
  readonly settling = new Set<string>();
  /** Reads a repo again. The mirror sets this. */
  onStale: (repo: string) => void = () => {};
  private readonly clientId = `${HUB}-${Date.now()}`;
  private mutations = 0;
  private ids = 0;
  private work: ((tx: Tx) => void) | undefined;
  private readonly unfinished = new Set<Promise<unknown>>();
  private readonly waiting = new Map<string, Set<() => void>>();

  constructor(
    readonly config: HubConfig,
    readonly keys: Keys,
  ) {
    const { sharedServer } = config;
    const shared = sharedServer && new SharedServer(sharedServer.url, Bun.env[sharedServer.tokenEnv] ?? "", sharedServer.every * 1000);
    for (const repo of config.repos) this.engines.set(repo.name, repo.shared ? new SharedEngine(shared!, repo.shared) : new Engine(repo.engine));
    this.access = config.access && new Access(config.access, new URL(config.url).origin);
    const run = sync.mutators;

    this.server = createSyncServer(sync, {
      backend: sqliteSyncBackend(join(config.data, "sync.sqlite")),
      // Windows are for people. Agents use the API, so that they can't answer for a person.
      authenticate: async (request, key) => {
        const caller = this.keys.caller(key);
        if (caller) return caller.kind === "person" ? { actor: caller.name } : null;
        return (await this.access?.person(request)) ? { actor: config.person } : null;
      },
      mutators: {
        refresh: (tx, _input, { actor }) => {
          if (actor === HUB) this.work?.(tx);
          else for (const { name } of config.repos) queueMicrotask(() => this.onStale(name));
        },
        answer: (tx, input, context) => {
          const before = tx.decisions.get(input.decisionId);
          if (!before) throw reject("not_found", "This question is gone.");
          if (before.status !== "open") throw reject("conflict", "This was already answered or withdrawn.");
          if (!before.options[input.choice]) {
            if (before.kind !== "question") throw reject("validation", "Pick one of the options.");
            if (!input.note.trim()) throw reject("validation", "Write an answer first.");
          }
          run.answer.run(tx, input, context);
          const answered = tx.decisions.get(input.decisionId)!;
          queueMicrotask(() => {
            this.wake(answered.id);
            if (answered.kind === "escalation") this.finish(this.settle(answered));
          });
        },
        createTask: (tx, input, context) => {
          if (!tx.repos.has(input.repo)) throw reject("not_found", `There is no repo ${input.repo}.`);
          if (!input.title.trim()) throw reject("validation", "Give the task a title.");
          run.createTask.run(tx, input, context);
        },
        unpark: (tx, input, context) => {
          const change = tx.changes.get(input.changeId);
          if (change?.state !== "waiting") throw reject("conflict", "This change isn't parked any more.");
          if (tx.repos.get(change.repo)?.readOnly) throw reject("conflict", "The hub only reads this repo.");
          run.unpark.run(tx, input, context);
          queueMicrotask(() => this.finish(this.tell(change, input.drop ? "Abandon" : "ResumeFromWait", "")));
        },
        openFile: (tx, { repo, path }) => {
          const found = this.repo(repo);
          const sha = tx.repos.get(repo)?.headSha;
          if (!found || !sha) throw reject("not_found", `There is no repo ${repo}.`);
          const files = tx.files.all();
          for (const old of files.slice(0, Math.max(0, files.length - MAX_FILES))) tx.files.delete(old.id);
          tx.files.put({ id: `${repo}:${path}`, repo, path, sha, ...fileAt(found.git, sha, path) });
        },
        openChange: (tx, { id }) => {
          this.readCode(tx, id);
        },
        revokeAgent: (tx, input, context) => {
          this.keys.revokeAgent(input.name);
          run.revokeAgent.run(tx, input, context);
        },
      },
    });
  }

  repo(name: string): RepoConfig | undefined {
    return this.config.repos.find((repo) => repo.name === name);
  }

  /** Changes the shared data, all or nothing, and tells every open window. */
  write<T>(work: (tx: Tx) => T): T {
    let result: T;
    this.work = (tx) => {
      result = work(tx);
    };
    try {
      const { results } = this.server.push(
        { protocolVersion: 1, schemaHash: sync.schemaHash, clientGroupId: this.clientId, clientId: this.clientId, mutations: [{ id: ++this.mutations, name: "refresh", input: {} }] } as any,
        { actor: HUB },
      );
      const failed = results.find((one) => one.status === "rejected");
      if (failed) throw new Error("error" in failed ? String(failed.error) : "The write was rejected");
    } finally {
      this.work = undefined;
    }
    return result!;
  }

  row<Name extends keyof Tx & string>(collection: Name, id: string): Rows<Name> | undefined {
    return this.server.backend.getRecord(collection, id) as Rows<Name> | undefined;
  }

  rows<Name extends keyof Tx & string>(collection: Name): Rows<Name>[] {
    return this.server.backend.getAllRecords(collection) as Rows<Name>[];
  }

  /** Sorts by when it was made. */
  id(prefix: string): string {
    this.ids = (this.ids + 1) % 46_656;
    return `${prefix}_${Date.now().toString(36)}${this.ids.toString(36).padStart(3, "0")}`;
  }

  log(tx: Tx, { repo, taskId = "", changeId = "", actor, text, body = "", at = Date.now() }: NewEvent): void {
    tx.events.put({ id: this.id("ev"), at, repo, taskId, changeId, actor, text, body });
    if (tx.events.count() <= MAX_EVENTS) return;
    const old = [...tx.events.all()].sort((a, b) => a.at - b.at);
    for (const event of old.slice(0, MAX_EVENTS / 10)) tx.events.delete(event.id);
  }

  ask(tx: Tx, decision: Omit<Decision, "status" | "choice" | "answer" | "note" | "askedAt" | "answeredAt">, asks: string): Decision {
    const row: Decision = { ...decision, status: "open", choice: -1, answer: "", note: "", askedAt: Date.now(), answeredAt: 0 };
    tx.decisions.put(row);
    this.log(tx, { repo: row.repo, taskId: row.taskId, changeId: row.changeId, actor: row.agent || "Vein", text: asks, body: row.question });
    return row;
  }

  /** Gets the code of a change that is only in Git, the first time that someone wants it. */
  readCode(tx: Tx, id: string): void {
    const change = tx.changes.get(id);
    const repo = change?.unread && this.repo(change.repo);
    if (!repo) return;
    const commits = [...tx.commits.by("byChange", id)].sort((a, b) => a.order - b.order);
    const code = codeOf(repo.git, tx.repos.get(repo.name)?.trunk ?? "", change.commitSha, change.state === "branch", commits.map(({ sha }) => sha));
    tx.changes.patch(id, { diff: code.diff, unread: false });
    commits.forEach((commit, index) => tx.commits.patch(commit.id, { diff: code.steps[index]! }));
  }

  /** The same, for an agent. */
  codeIsRead(id: string): void {
    if (this.row("changes", id)?.unread) this.write((tx) => this.readCode(tx, id));
  }

  /** A change that a person approved is now one of its vein-server's. */
  landed(proposed: string, bundleId: string): void {
    this.write((tx) => {
      this.replace(tx, proposed, bundleId);
    });
  }

  /** All that was said about a change goes to the one that takes its place. */
  replace(tx: Tx, proposed: string, bundleId: string): void {
    if (!tx.changes.has(proposed)) return;
    tx.changes.delete(proposed);
    for (const { id } of tx.commits.by("byChange", proposed)) tx.commits.delete(id);
    for (const { id } of tx.findings.by("byChange", proposed)) tx.findings.patch(id, { changeId: bundleId });
    for (const { id } of tx.notes.by("byChange", proposed)) tx.notes.patch(id, { changeId: bundleId });
    for (const { id } of tx.chapters.by("byChange", proposed)) tx.chapters.patch(id, { changeId: bundleId });
    for (const { id, what } of tx.reads.by("byChange", proposed)) {
      tx.reads.delete(id);
      tx.reads.put({ id: `${bundleId}:${what}`, changeId: bundleId, what });
    }
    for (const { id } of tx.decisions.by("byChange", proposed)) tx.decisions.patch(id, { changeId: bundleId });
  }

  /** Resolves when someone answers, or after `ms`. */
  answered(decisionId: string, ms: number): Promise<void> {
    if (ms <= 0 || this.row("decisions", decisionId)?.status !== "open") return Promise.resolve();
    return new Promise((resolve) => {
      const waiters = this.waiting.get(decisionId) ?? new Set();
      this.waiting.set(decisionId, waiters);
      const done = () => {
        clearTimeout(timer);
        waiters.delete(done);
        if (waiters.size === 0) this.waiting.delete(decisionId);
        resolve();
      };
      const timer = setTimeout(done, ms);
      waiters.add(done);
    });
  }

  wake(decisionId: string): void {
    for (const done of [...(this.waiting.get(decisionId) ?? [])]) done();
  }

  /** Does what a person decided about a change that needs them. */
  private async settle(decision: Decision): Promise<void> {
    const change = this.row("changes", decision.changeId);
    if (!change) return;
    const parked = decision.choice === 1;
    const done = await this.tell(change, parked ? "ParkWaiting" : "Abandon", decision.note);
    if (!done || decision.choice !== 0) return;
    const failure = lastFailure(this.rows("checks"), change.id);
    this.write((tx) => {
      const id = this.id("task");
      const parts = [
        decision.note,
        `An earlier attempt at this was closed: change ${change.id}. Read it with get_change before you start.`,
        failure && `${failure.name} failed with exit code ${failure.exitCode}:\n\`\`\`\n${failure.log.trim()}\n\`\`\``,
      ];
      const now = Date.now();
      tx.tasks.put({ id, repo: change.repo, title: change.title, body: parts.filter(Boolean).join("\n\n"), status: "open", agent: "", createdBy: this.config.person, createdAt: now, updatedAt: now });
      this.log(tx, { repo: change.repo, taskId: id, changeId: change.id, actor: this.config.person, text: "opened a task to try this again" });
    });
  }

  /** If vein-server refuses, the mirror puts its state back, and asks again if the change still needs someone. */
  private async tell(change: Change, action: "Abandon" | "ParkWaiting" | "ResumeFromWait", note: string): Promise<boolean> {
    this.settling.add(change.id);
    try {
      await this.engines.get(change.repo)!.transition(change.id, action, note);
      return true;
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      this.write((tx) => this.log(tx, { repo: change.repo, taskId: change.taskId, changeId: change.id, actor: "Vein", text: "couldn't do that", body: why }));
      return false;
    } finally {
      this.settling.delete(change.id);
      this.onStale(change.repo);
    }
  }

  private finish(work: Promise<unknown>): void {
    const done = work.catch((error) => console.error(error)).finally(() => this.unfinished.delete(done));
    this.unfinished.add(done);
  }

  async close(): Promise<void> {
    await Promise.all(this.unfinished);
    this.server.stop();
    this.keys.close();
  }
}
