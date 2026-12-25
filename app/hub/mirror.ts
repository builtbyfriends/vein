// Copies each repo's state from Git and its vein-server into the data that windows see.
import type { ChangeState } from "../src/sync";
import { loadTrain, type RepoConfig } from "./config";
import { stateOf, type EngineBundle, type EngineReceipt } from "./engine";
import { contextsOf, fileAt, headOf, landings, pathsAt, patchOf, timeOf, transcriptOf, type Patch } from "./git";
import { pastOf, refsOf, type Past } from "./history";
import { ESCALATION_OPTIONS, lastFailure, type Change, type Hub, type Tx } from "./hub";
import { follow } from "./upstream";

/** vein-server only lists these. The hub asks for the others one by one, until they are done. */
const DONE: readonly ChangeState[] = ["verified", "abandoned", "rejected", "proposed", "approved", "merged", "branch"];

const FOLLOW_EVERY_MS = 30_000;

const NEWS: Partial<Record<ChangeState, string>> = {
  verified: "ran the central checks, and they passed",
  quarantined: "took it off trunk, because the central checks failed",
  fix_forward: "holds releases until this is fixed, because the central checks failed and it can't be taken out",
  fixing: "sent it to an agent to fix",
  re_queued: "put the fix on trunk",
  needs_hil: "ran out of automatic fixes",
  waiting: "parked it",
  abandoned: "closed it for good",
};

interface Fresh {
  bundle: EngineBundle;
  receipts: EngineReceipt[];
  state: ChangeState;
  landedAt: number;
  patch: Patch;
  transcript: string;
}

export class Mirror {
  private readonly running = new Map<string, Promise<void>>();
  private readonly again = new Set<string>();
  /** The branches of each repo when the hub last read its history, and what was known from its vein-server. */
  private readonly histories = new Map<string, string>();
  private readonly followed = new Map<string, { at: number; said: string }>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private stopped = false;

  constructor(private readonly hub: Hub) {
    hub.onStale = (repo) => void this.read(repo);
  }

  start(): void {
    this.timer = setInterval(() => void this.readAll(), this.hub.config.pollMs);
  }

  async stop(): Promise<void> {
    clearInterval(this.timer);
    this.stopped = true;
    this.again.clear();
    await Promise.all(this.running.values());
  }

  readAll = () => Promise.all(this.hub.config.repos.map(({ name }) => this.read(name)));

  /** One at a time for each repo. A request during a read makes it run once more, so that nothing is missed. */
  read(name: string): Promise<void> {
    if (this.stopped) return Promise.resolve();
    const running = this.running.get(name);
    if (running) {
      this.again.add(name);
      return running;
    }
    const run = (async () => {
      do {
        this.again.delete(name);
        await this.readOnce(this.hub.repo(name)!).catch((error) => this.fail(name, error));
      } while (this.again.has(name));
    })().finally(() => this.running.delete(name));
    this.running.set(name, run);
    return run;
  }

  /** Asks upstream once in a while. In between, this is the last answer. */
  private async upstreamOf(repo: RepoConfig, trunk: string): Promise<string> {
    if (!repo.upstream) return "";
    const last = this.followed.get(repo.name);
    if (last && Date.now() - last.at < FOLLOW_EVERY_MS) return last.said;
    const said = await follow(repo, trunk).catch((error) => `Vein couldn't reach upstream: ${error instanceof Error ? error.message : error}`);
    this.followed.set(repo.name, { at: Date.now(), said });
    return said;
  }

  private fail(name: string, error: unknown): void {
    const problem = error instanceof Error ? error.message : String(error);
    const before = this.hub.row("repos", name);
    if (before?.problem === problem) return;
    this.hub.write((tx) => tx.repos.put({ description: "", trunk: "", headSha: "", cloneUrl: "", engineOnline: false, readOnly: this.hub.engines.get(name)!.readOnly, upstream: "", ...before, id: name, problem }));
  }

  private async readOnce(repo: RepoConfig): Promise<void> {
    const { hub } = this;
    const { name } = repo;
    const engine = hub.engines.get(name)!;
    const { trunk } = await loadTrain(repo);
    // First, because it can move trunk.
    const upstream = await this.upstreamOf(repo, trunk);
    const head = await headOf(repo.git, trunk);
    const row = { id: name, description: repo.description ?? "", trunk, headSha: head, cloneUrl: `${hub.config.url}/r/${name}.git`, engineOnline: true, readOnly: engine.readOnly, problem: "", upstream };

    const before = hub.row("repos", name);
    if (before?.headSha !== head) {
      const tree = await pathsAt(repo.git, head);
      hub.write((tx) => {
        tx.trees.put({ id: name, sha: head, ...tree });
        const readme = tree.paths.split("\n").find((path) => /^readme(\.\w+)?$/i.test(path));
        if (readme && !tx.files.has(`${name}:${readme}`)) tx.files.put({ id: `${name}:${readme}`, repo: name, path: readme, sha: "", content: "", note: "" });
        for (const file of tx.files.all()) {
          if (file.repo === name && file.sha !== head) tx.files.put({ ...file, sha: head, ...fileAt(repo.git, head, file.path) });
        }
      });
    }

    // Git still shows the code while its vein-server is down.
    const answers = await Promise.all([engine.status(), engine.quarantine()]).catch((error: unknown) => error as Error);
    if (answers instanceof Error) {
      if (before?.engineOnline !== false || before.headSha !== head || before.upstream !== upstream) hub.write((tx) => tx.repos.put({ ...row, engineOnline: false }));
      return this.readHistory(repo, trunk);
    }
    const [status, open] = answers;
    if (status.problem) row.upstream = `Its vein-server says: ${status.problem}`;

    const landed = new Map<string, number>();
    for (const landing of await landings(repo.git, trunk)) if (!landed.has(landing.bundleId)) landed.set(landing.bundleId, landing.at);
    const known = new Map(hub.rows("changes").filter((change) => change.repo === name && !isFromGit(change)).map((change) => [change.id, change]));
    const wanted = new Set(open.map(({ id }) => id));
    for (const id of [...landed.keys(), ...(await contextsOf(repo.git))]) if (!known.has(id)) wanted.add(id);
    for (const change of known.values()) if (!DONE.includes(change.state)) wanted.add(change.id);

    const fresh: Fresh[] = [];
    for (const id of wanted) {
      // Anyone can write a trailer in a commit message, so not each of these is a bundle.
      const detail = await engine.bundle(id).catch(() => undefined);
      if (!detail) continue;
      const state = stateOf(detail.bundle);
      if (state === "pending_admission") continue;
      const old = known.get(id);
      const same = old?.commitSha === detail.bundle.commit_sha;
      const patch = same ? { diff: old.diff, added: old.added, removed: old.removed, files: old.files } : await patchOf(repo.git, detail.bundle.commit_sha).catch(() => ({ diff: "", added: 0, removed: 0, files: 0 }));
      const transcript = old?.transcript || (await transcriptOf(repo.git, id)) || detail.bundle.context.transcript_preview;
      fresh.push({ ...detail, state, landedAt: old?.landedAt ?? landed.get(id) ?? (await timeOf(repo.git, detail.bundle.commit_sha)), patch, transcript });
    }

    const domains = status.domains.map((domain) => ({
      id: `${name}:${domain.domain}`,
      repo: name,
      name: domain.domain,
      lkgrSha: domain.lkgr_sha,
      pending: domain.pending_count,
      broken: domain.quarantined_count + domain.fix_forward_count + domain.needs_hil_count,
    }));

    // Compares first, because every write wakes every window.
    const differs = (collection: "repos" | "domains" | "changes" | "checks", next: { id: string }) => !Bun.deepEquals(hub.row(collection, next.id), next);
    const changes = fresh.filter(({ bundle }) => !hub.settling.has(bundle.id)).map((one) => ({ one, row: this.changeOf(name, one) }));
    const checks = fresh.flatMap(({ bundle, receipts }) => receipts.map((receipt, order) => checkOf(bundle.id, receipt, order)));
    const newChanges = changes.filter(({ row }) => differs("changes", row));
    const newChecks = checks.filter((check) => differs("checks", check));
    const newDomains = domains.filter((domain) => differs("domains", domain));
    if (!newChanges.length && !newChecks.length && !newDomains.length && !differs("repos", row)) return this.readHistory(repo, trunk);

    // The history of a repo that was just added isn't news.
    const firstTime = !before || known.size === 0 && changes.length > 5;
    hub.write((tx) => {
      tx.repos.put(row);
      for (const domain of newDomains) tx.domains.put(domain);
      for (const check of newChecks) tx.checks.put(check);
      for (const { row: change } of newChanges) {
        const old = tx.changes.get(change.id);
        tx.changes.put(change);
        if (!firstTime) this.report(tx, old, change);
        this.escalate(tx, change);
      }
    });
    await this.readHistory(repo, trunk);
  }

  /** Adds what only Git knows. A landing that its vein-server knows too stays that one, and gets the branch that it came from. */
  private async readHistory({ name, git }: RepoConfig, trunk: string): Promise<void> {
    const { hub } = this;
    const all = hub.rows("changes").filter((change) => change.repo === name);
    const bundles = all.filter((change) => !isFromGit(change));
    const state = `${await refsOf(git)}${bundles.map(({ id, commitSha }) => `${id} ${commitSha}`).join("\n")}`;
    if (this.histories.get(name) === state) return;
    const past = await pastOf(git, trunk);
    const bySha = new Map(bundles.map((change) => [change.commitSha, change]));
    const byId = new Map(bundles.map((change) => [change.id, change]));
    const kept = new Set(past.map((one) => idOf(name, one)));
    const steps = new Map(past.flatMap((one) => one.steps.map(({ sha }) => [sha, one] as const)));
    hub.write((tx) => {
      for (const one of past) {
        const id = idOf(name, one);
        // Its vein-server already said that it took the change out.
        if (bundles.length > 0 && one.title.startsWith("revert(quarantine):")) continue;
        const bundle = byId.get(one.bundleId) ?? bySha.get(one.sha);
        const startedAt = one.steps[0]?.at ?? 0;
        if (bundle) {
          hub.replace(tx, id, bundle.id);
          if (one.steps.length > 0 && tx.commits.by("byChange", bundle.id).length === 0) {
            tx.changes.patch(bundle.id, { branch: one.branch, startedAt, unread: true });
            putSteps(tx, bundle.id, one);
          }
          continue;
        }
        const old = tx.changes.get(id);
        if (old?.commitSha === one.sha) continue;
        for (const commit of tx.commits.by("byChange", id)) tx.commits.delete(commit.id);
        tx.changes.put({
          id, repo: name, domain: "", title: one.title || one.branch || "No description", body: one.body, state: one.isOpen ? "branch" : "merged", agent: one.by, author: one.by, taskId: old?.taskId ?? "",
          commitSha: one.sha, irreversible: false, entangled: false, diverged: false, attempts: 0, maxAttempts: 0, landedAt: one.at, branch: one.branch, startedAt, unread: true,
          added: one.added, removed: one.removed, files: one.files, diff: "", transcript: "",
        });
        putSteps(tx, id, one);
      }
      // A branch that is gone. If it got to trunk, what was said about it goes there too.
      for (const { id, state, commitSha } of all) {
        if (state !== "branch" || kept.has(id)) continue;
        const into = steps.get(commitSha);
        if (into) hub.replace(tx, id, byId.get(into.bundleId)?.id ?? bySha.get(into.sha)?.id ?? idOf(name, into));
        else {
          for (const commit of tx.commits.by("byChange", id)) tx.commits.delete(commit.id);
          tx.changes.delete(id);
        }
      }
    });
    this.histories.set(name, state);
  }

  private changeOf(repo: string, { bundle, state, landedAt, patch, transcript }: Fresh): Change {
    const { context } = bundle;
    const { branch = "", startedAt = 0, unread = false } = this.hub.row("changes", bundle.id) ?? {};
    const task = this.hub.row("tasks", context.thread_id);
    return {
      id: bundle.id,
      repo,
      domain: bundle.domain,
      title: context.intent.split("\n")[0]!.trim() || "No description",
      body: context.intent.split("\n").slice(1).join("\n").trim(),
      state,
      agent: this.hub.keys.landedBy(repo, bundle.id) ?? context.agent,
      author: context.author,
      // A person can also link one later.
      taskId: task?.repo === repo ? task.id : (this.hub.row("changes", bundle.id)?.taskId ?? ""),
      commitSha: bundle.commit_sha,
      irreversible: bundle.irreversible,
      entangled: bundle.entangled,
      diverged: bundle.receipt_diverged,
      attempts: bundle.fix_attempts,
      maxAttempts: bundle.max_fix_attempts,
      landedAt,
      branch,
      startedAt,
      unread,
      ...patch,
      transcript,
    };
  }

  private report(tx: Tx, old: Change | undefined, change: Change): void {
    const about = { repo: change.repo, taskId: change.taskId, changeId: change.id, body: change.title };
    if (!old) this.hub.log(tx, { ...about, actor: change.agent, text: "landed a change" });
    if (old?.state === change.state) return;
    const news = NEWS[change.state];
    if (news) this.hub.log(tx, { ...about, actor: "Vein", text: news });
  }

  /** Keeps exactly one open question for a change that needs a person, and none for one that doesn't. */
  private escalate(tx: Tx, change: Change): void {
    // An answer here couldn't reach its vein-server.
    if (this.hub.engines.get(change.repo)?.readOnly) return;
    const open = tx.decisions.all().find((decision) => decision.changeId === change.id && decision.kind === "escalation" && decision.status === "open");
    if (change.state !== "needs_hil") {
      if (open) tx.decisions.patch(open.id, { status: "withdrawn" });
      return;
    }
    if (open) return;
    const failure = lastFailure(tx.checks.all(), change.id);
    const stays = change.irreversible || change.entangled;
    const context = [
      stays
        ? `It is still on trunk, because it can't be taken out cleanly. Releases of ${change.domain} wait until this is settled.`
        : "It is already off trunk, so nothing else is blocked.",
      `${change.attempts} of ${change.maxAttempts} automatic fixes were tried.`,
      failure && `${failure.name} still fails:\n\`\`\`\n${failure.log.trim().split("\n").slice(-12).join("\n")}\n\`\`\``,
    ];
    this.hub.ask(
      tx,
      {
        id: this.hub.id("ask"),
        kind: "escalation",
        repo: change.repo,
        taskId: change.taskId,
        changeId: change.id,
        agent: "",
        question: `What should happen with “${change.title}”?`,
        context: context.filter(Boolean).join("\n\n"),
        diff: "",
        options: ESCALATION_OPTIONS,
        recommended: -1,
      },
      "asked what to do",
    );
  }
}

function checkOf(changeId: string, receipt: EngineReceipt, order: number) {
  return {
    id: receipt.id,
    changeId,
    order,
    name: receipt.check_name,
    command: receipt.command,
    central: /central/i.test(receipt.trust_tier),
    exitCode: receipt.exit_code,
    durationMs: receipt.duration_ms,
    runner: receipt.runner_id,
    log: receipt.log_tail.slice(0, 20_000),
  };
}

const isFromGit = ({ state }: Change) => state === "merged" || state === "branch";
/** Without characters that mean something in an address. */
const idOf = (repo: string, { isOpen, branch, sha }: Past) => (isOpen ? `branch_${repo}_${branch.replace(/[^\w.-]/g, "-")}` : `git_${repo}_${sha.slice(0, 12)}`);

function putSteps(tx: Tx, changeId: string, { steps }: Past): void {
  steps.forEach(({ sha, title, at }, order) => tx.commits.put({ id: `${changeId}:${order}`, changeId, order, sha, title, at, diff: "" }));
}
