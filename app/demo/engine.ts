// Stands in for vein-server in the demo and in the tests, on computers that don't have Blood. It has the same HTTP API
// and moves real commits, but it doesn't verify signatures. Never land on it for real.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EngineBundle, EngineReceipt } from "../hub/engine";
import { matches } from "../hub/gate";

interface Check {
  name: string;
  command: string;
}
export interface TrainFile {
  repo: string;
  trunk: string;
  max_fix_attempts: number;
  irreversible_paths: string[];
  domains: { name: string; paths: string[]; tier1_checks: Check[]; tier2_checks: Check[] }[];
}
type Bundle = EngineBundle & { tree_sha: string; parent_sha: string };

const identity = { GIT_AUTHOR_NAME: "Vein", GIT_AUTHOR_EMAIL: "vein@example.com", GIT_COMMITTER_NAME: "Vein", GIT_COMMITTER_EMAIL: "vein@example.com" };

export async function sh(cwd: string, command: string[], env: Record<string, string> = {}): Promise<{ code: number; out: string }> {
  const run = Bun.spawn(command, { cwd, env: { ...process.env, ...identity, ...env }, stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([run.stdout.text(), run.stderr.text(), run.exited]);
  return { code, out: (out + err).trim() };
}

export async function ok(cwd: string, ...command: string[]): Promise<string> {
  const { code, out } = await sh(cwd, command);
  if (code !== 0) throw new Error(`${command.join(" ")}: ${out}`);
  return out;
}

export function startEngine(origin: string, train: TrainFile, port = 0) {
  const bundles = new Map<string, Bundle>();
  const receipts: (EngineReceipt & { bundle_id: string })[] = [];
  const good = new Map<string, string>();
  let queue: Promise<unknown> = Promise.resolve();

  const inClone = async <T>(work: (dir: string) => Promise<T>): Promise<T> => {
    const dir = await mkdtemp(join(tmpdir(), "vein-demo-"));
    try {
      await ok(dir, "git", "clone", "-q", "-b", train.trunk, origin, ".");
      return await work(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
  const list = () => [...bundles.values()];

  async function land(body: any) {
    const { bundle } = body;
    const domain = train.domains.find(({ name }) => name === bundle.domain) ?? train.domains[0]!;
    const missing = domain.tier1_checks.filter((check) => !body.receipts.some((receipt: any) => receipt.check_name === check.name && receipt.exit_code === 0 && receipt.signature));
    if (missing.length) return { admitted: false, bundle_id: bundle.id, commit_sha: "", state: "PendingAdmission", reason: "run missing Tier-1 checks", missing_checks: missing };
    return inClone(async (dir) => {
      await Bun.write(join(dir, ".git/change.bundle"), Buffer.from(body.git_bundle_b64, "base64"));
      await ok(dir, "git", "fetch", "-q", ".git/change.bundle", "HEAD:refs/remotes/candidate/head");
      const touched = (await ok(dir, "git", "diff", "--name-only", "HEAD...refs/remotes/candidate/head")).split("\n");
      const merge = await sh(dir, ["git", "merge", "--squash", "refs/remotes/candidate/head"]);
      if (merge.code !== 0) throw new Error(`merge conflict landing ${bundle.id}`);
      await ok(dir, "git", "commit", "-q", "-m", `${bundle.context.intent}\n\nVein-Bundle: ${bundle.id}\nVein-Domain: ${domain.name}\nVein-Thread: ${bundle.context.thread_id}`);
      const commit = await ok(dir, "git", "rev-parse", "HEAD");
      await ok(dir, "git", "push", "-q", "origin", `HEAD:refs/heads/${train.trunk}`);
      await Bun.write(join(dir, ".git/context"), body.full_transcript || bundle.context.transcript_preview);
      const blob = await ok(origin, "git", "hash-object", "-w", join(dir, ".git/context"));
      await ok(origin, "git", "update-ref", `refs/context/${bundle.id}`, blob);
      const irreversible = bundle.irreversible || touched.some((path) => train.irreversible_paths.some((pattern) => matches(path, pattern)));
      bundles.set(bundle.id, { ...bundle, domain: domain.name, commit_sha: commit, irreversible, max_fix_attempts: train.max_fix_attempts, state: "Admitted" });
      receipts.push(...body.receipts);
      return { admitted: true, bundle_id: bundle.id, commit_sha: commit, state: "Admitted", reason: "admitted", missing_checks: [] };
    });
  }

  /** Runs the central checks on each waiting commit, oldest first, and takes out the ones that fail. */
  async function tick() {
    const domains = [];
    for (const domain of train.domains) {
      const waiting = list().filter((bundle) => bundle.domain === domain.name && ["Admitted", "ReQueued"].includes(bundle.state));
      for (const bundle of waiting) {
        await inClone(async (dir) => {
          await ok(dir, "git", "checkout", "-q", bundle.commit_sha);
          let passed = true;
          for (const check of domain.tier2_checks) {
            const start = performance.now();
            const { code, out } = await sh(dir, ["bash", "-c", check.command]);
            receipts.push({
              id: `rcp_${bundle.id}_${check.name}_${bundle.fix_attempts}`, bundle_id: bundle.id, check_name: check.name, command: check.command, exit_code: code,
              duration_ms: Math.round(performance.now() - start), log_tail: out.slice(-2000), runner_id: "central-1", trust_tier: "CentralTrusted",
            });
            passed &&= code === 0;
          }
          if (passed) {
            bundle.state = "Verified";
            good.set(domain.name, bundle.commit_sha);
            return;
          }
          bundle.receipt_diverged = true;
          await ok(dir, "git", "checkout", "-q", train.trunk);
          const revert = bundle.irreversible ? { code: 1 } : await sh(dir, ["git", "revert", "--no-commit", bundle.commit_sha]);
          if (revert.code !== 0) {
            bundle.state = "FixForward";
            bundle.entangled = !bundle.irreversible;
            return;
          }
          await ok(dir, "git", "commit", "-q", "-m", `revert(quarantine): ${bundle.commit_sha}\n\nVein-Quarantined-Bundle: ${bundle.id}`);
          await ok(dir, "git", "push", "-q", "origin", `HEAD:refs/heads/${train.trunk}`);
          bundle.state = "Quarantined";
        });
      }
      domains.push({ domain: domain.name, ran: waiting.length > 0, passed: waiting.every(({ state }) => state === "Verified") });
    }
    return { domains, recoveries: [], incidents_synced: 0, doomed_promoted: false };
  }

  /** `apply_quarantine_action` in core/src/policy.blood. */
  function transition(bundle: Bundle, action: string): boolean {
    const { state, fix_attempts: tries, max_fix_attempts: most } = bundle;
    const move = (from: string[], to: string) => from.includes(state) && Boolean((bundle.state = to));
    if (action === "ClaimFix") {
      if (tries >= most) return move(["Quarantined", "FixForward"], "NeedsHil");
      return move(["Quarantined", "FixForward"], "Fixing") && Boolean(++bundle.fix_attempts);
    }
    if (action === "FixPassed") return move(["Fixing"], "ReQueued");
    if (action === "FixFailed") return move(["Fixing"], tries >= most ? "NeedsHil" : "Quarantined");
    if (action === "EscalateHil") return move(["Quarantined", "Fixing", "FixForward"], "NeedsHil");
    if (action === "ParkWaiting") return move(["Quarantined", "NeedsHil"], "Waiting");
    if (action === "ResumeFromWait") return move(["Waiting"], "Quarantined");
    if (action === "Abandon") return move(["Quarantined", "NeedsHil", "Waiting", "FixForward"], "Abandoned");
    return false;
  }

  async function answer(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    const [, kind, id, rest] = pathname.split("/");
    if (pathname === "/health") return Response.json({ status: "ok", engine: "vein-demo-stand-in" });
    if (pathname === "/train/status") {
      const count = (domain: string, ...states: string[]) => list().filter((bundle) => bundle.domain === domain && states.includes(bundle.state)).length;
      const domains = train.domains.filter(({ name }) => list().some((bundle) => bundle.domain === name)).map(({ name }) => ({
        domain: name, lkgr_sha: good.get(name) ?? "", pending_count: count(name, "Admitted", "ReQueued"), quarantined_count: count(name, "Quarantined", "Fixing"),
        fix_forward_count: count(name, "FixForward"), needs_hil_count: count(name, "NeedsHil"),
      }));
      return Response.json({ total_bundles: bundles.size, total_receipts: receipts.length, domains });
    }
    if (pathname === "/quarantine") return Response.json(list().filter(({ state }) => ["Quarantined", "Fixing", "FixForward", "NeedsHil", "Waiting"].includes(state)));
    if (pathname === "/bundles/land") return Response.json(await land(await request.json()));
    if (pathname === "/train/tick") return Response.json(await tick());
    const bundle = bundles.get(decodeURIComponent(id ?? ""));
    if (!bundle) return Response.json({ detail: `bundle not found: ${id}` }, { status: 404 });
    if (kind === "bundles") return Response.json({ bundle, receipts: receipts.filter((receipt) => receipt.bundle_id === bundle.id) });
    if (kind === "quarantine" && rest === "transition") {
      const { action } = (await request.json()) as { action: string };
      return transition(bundle, action) ? Response.json(bundle) : Response.json({ detail: `illegal quarantine transition from ${bundle.state}` }, { status: 409 });
    }
    return Response.json({ detail: "not found" }, { status: 404 });
  }

  const server = Bun.serve({
    port,
    hostname: "127.0.0.1",
    idleTimeout: 255,
    // One write at a time, as in vein-server.
    fetch(request) {
      if (request.method === "GET") return answer(request);
      const result = queue.then(() => answer(request)).catch((error) => Response.json({ detail: String(error.message ?? error) }, { status: 409 }));
      queue = result;
      return result;
    },
  });
  return { url: server.url.toString().replace(/\/$/, ""), bundles, tick, stop: () => server.stop(true) };
}
