// What agents and people may ask of a repo's vein-server. A change that can't be undone waits here for a person.
import type { Caller } from "./keys";
import { loadTrain, type RepoConfig } from "./config";
import { snake } from "./engine";
import { clip, inspectBundle, type Candidate } from "./git";
import { APPROVAL_OPTIONS, type Hub } from "./hub";

/** The same as `path_matches_pattern` in core/src/policy.blood. */
export function matches(path: string, pattern: string): boolean {
  if (pattern.endsWith("/**")) return path.startsWith(pattern.slice(0, -2));
  if (pattern.endsWith("/*")) return path.startsWith(pattern.slice(0, -1));
  return path === pattern;
}

const AGENT_ACTIONS = ["claim_fix", "fix_passed", "fix_failed", "escalate_hil"];
const READS = [/^\/health$/, /^\/train\/status$/, /^\/quarantine$/, /^\/quarantine\/[^/]+\/handoff$/, /^\/bundles\/[^/]+$/];
const WRITES = ["/train/tick", "/incidents/doomed", "/releases/link"];

const say = (status: number, error: string) => Response.json({ error }, { status });

/** The answer that the `vein` CLI expects when a change doesn't land. */
const held = (bundleId: string, state: "PendingAdmission" | "Rejected", reason: string) =>
  Response.json({ admitted: false, bundle_id: bundleId, commit_sha: "", state, reason, missing_checks: [] });

export async function throughGate(hub: Hub, caller: Caller, repo: RepoConfig, request: Request, path: string): Promise<Response> {
  const engine = hub.engines.get(repo.name)!;
  if (request.method === "GET" && READS.some((read) => read.test(path))) return pass(await engine.forward("GET", path));
  if (request.method !== "POST") return say(404, `Not found: ${request.method} ${path}`);

  if (engine.readOnly) return say(403, "The hub only reads this repo. Use its own vein-server to change it");

  const raw = await request.text();
  let body: any = {};
  if (raw) {
    try {
      body = JSON.parse(raw);
    } catch {
      return say(400, "The body isn't JSON");
    }
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return say(400, "The body must be a JSON object");

  if (path === "/bundles/land") return land(hub, caller, repo, body);

  const forward = async () => {
    const response = pass(await engine.forward("POST", path, raw || undefined));
    hub.onStale(repo.name);
    return response;
  };
  if (/^\/quarantine\/[^/]+\/transition$/.test(path)) {
    if (caller.kind === "agent" && !AGENT_ACTIONS.includes(snake(String(body.action)))) {
      return say(403, `Only a person can do ${body.action}. Use ask_human if you need it`);
    }
    return forward();
  }
  if (path === "/receipts") {
    // vein-server believes the tier that a receipt states, and only central receipts release anything.
    if (/central/i.test(String(body.trust_tier))) return say(403, "Central receipts only come from vein-server itself");
    return forward();
  }
  // vein-server takes the change in an incident off trunk, without checking who reports it.
  if (path === "/incidents/doomed" && caller.kind === "agent") return say(403, "Only a person can report an incident. Use ask_human if you found one");
  if (WRITES.includes(path)) return forward();
  return say(404, `Not found: POST ${path}`);
}

async function land(hub: Hub, caller: Caller, repo: RepoConfig, body: any): Promise<Response> {
  const bundle = body.bundle;
  if (typeof bundle?.id !== "string" || typeof bundle.context !== "object" || bundle.context === null) return say(400, "This isn't a landing");
  if (caller.kind === "agent") bundle.context.agent = caller.name;

  let approved: string | undefined;
  // Without the commits, vein-server only answers with the checks to run. It can't land anything.
  if (typeof body.git_bundle_b64 === "string" && body.git_bundle_b64.trim() && repo.askBeforeIrreversible !== false) {
    const train = await loadTrain(repo);
    let landing: Candidate;
    try {
      landing = await inspectBundle(repo.git, train.trunk, body.git_bundle_b64);
    } catch (error) {
      return say(409, `The hub couldn't read these commits, so it didn't pass them on. Rebase on trunk and try again. ${error instanceof Error ? error.message : ""}`);
    }
    const answer = approval(hub, caller, repo, body, train.irreversiblePaths, landing);
    if (answer instanceof Response) return answer;
    approved = answer;
  }

  const response = await hub.engines.get(repo.name)!.forward("POST", "/bundles/land", JSON.stringify(body));
  const text = await response.text();
  let result: any;
  try {
    result = JSON.parse(text);
  } catch {
    result = undefined;
  }
  if (response.ok && result?.admitted) {
    if (caller.kind === "agent") hub.keys.recordLanding(repo.name, String(result.bundle_id), caller.name);
    if (approved) hub.landed(approved, String(result.bundle_id));
    hub.onStale(repo.name);
  }
  return new Response(text, { status: response.status, headers: { "Content-Type": "application/json" } });
}

/** Returns nothing when the change may land, or what a person approved. */
function approval(hub: Hub, caller: Caller, repo: RepoConfig, body: any, irreversiblePaths: string[], { paths, fingerprint, patch, commits }: Candidate): Response | string | undefined {
  const touched = paths.filter((path) => irreversiblePaths.some((pattern) => matches(path, pattern)));
  if (touched.length === 0 && body.bundle.irreversible !== true) return;

  const id = `approve_${repo.name}_${fingerprint}`;
  const known = hub.row("decisions", id);
  if (known?.status === "answered") {
    if (known.choice === 0) return id;
    return held(body.bundle.id, "Rejected", `${hub.config.person} said not to land this.${known.note ? ` ${known.note}` : ""}`);
  }
  if (!known) {
    const { context } = body.bundle;
    const intent = String(context.intent ?? "").slice(0, 2000);
    const task = hub.row("tasks", String(context.thread_id ?? ""));
    const listed = touched.slice(0, 12).map((path) => `- ${path}`);
    if (touched.length > listed.length) listed.push(`- and ${touched.length - listed.length} more`);
    const title = intent.split("\n")[0]!.slice(0, 200);
    const details = intent.split("\n").slice(1).join("\n").trim();
    const taskId = task?.repo === repo.name ? task.id : "";
    hub.write((tx) => {
      tx.changes.put({
        id, repo: repo.name, domain: String(body.bundle.domain ?? ""), title: title || "No description", body: details, state: "proposed", agent: caller.name,
        author: String(context.author ?? ""), taskId, commitSha: String(body.bundle.commit_sha ?? ""), irreversible: true, entangled: false, diverged: false,
        attempts: 0, maxAttempts: 0, landedAt: Date.now(), branch: "", startedAt: commits[0]?.at ?? 0, unread: false, ...patch, transcript: String(body.full_transcript || context.transcript_preview || "").slice(0, 40_000),
      });
      commits.forEach((commit, order) => tx.commits.put({ id: `${id}:${order}`, changeId: id, order, ...commit }));
      hub.ask(
        tx,
        {
          id,
          kind: "approval",
          repo: repo.name,
          taskId,
          changeId: id,
          agent: caller.name,
          question: `Land “${title || "a change with no description"}”?`,
          context: [
            touched.length > 0 ? `Vein can't undo this one if it goes wrong. It changes:\n${listed.join("\n")}` : "The agent marked this change as one that can't be undone.",
            details,
          ]
            .filter(Boolean)
            .join("\n\n"),
          diff: clip(patch.diff),
          options: APPROVAL_OPTIONS,
          recommended: -1,
        },
        "asked to land a change that can't be undone",
      );
    });
  }
  return held(
    body.bundle.id,
    "PendingAdmission",
    `This can't be undone, so ${hub.config.person} has to approve it. Call wait_for_answer with "${id}", and run vein land again when the answer is "${APPROVAL_OPTIONS[0]!.label}".`,
  );
}

const pass = (response: Response) =>
  new Response(response.body, { status: response.status, headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json" } });
