// What `vein land --auto-check` sends, for the demo and the tests.
import { join } from "node:path";
import { ok, sh } from "./engine";

export async function landHead(dir: string, server: string, { intent, thread = "", transcript = "", domain = "", trunk = "main" }: { intent: string; thread?: string; transcript?: string; domain?: string; trunk?: string }) {
  const [commit, tree, parent] = (await ok(dir, "git", "log", "-1", "--format=%H %T %P")).split(" ") as [string, string, string];
  const id = `bnd_${Bun.hash.xxHash64(`${commit}:${tree}`).toString(16)}`;
  const bundle = {
    id, repo: "", domain, commit_sha: commit, parent_sha: parent, tree_sha: tree, test_suite_sha: "demo", irreversible: false, entangled: false, fix_attempts: 0, max_fix_attempts: 0, receipt_diverged: false,
    context: { source: "vein-cli", thread_id: thread, intent, transcript_digest: "", transcript_preview: transcript.slice(0, 2048), author: "Demo", agent: "edge-agent" },
    state: "PendingAdmission",
  };
  const post = async (receipts: unknown[], commits: string) => {
    const response = await fetch(`${server}/bundles/land`, { method: "POST", body: JSON.stringify({ bundle, required_checks: [], receipts, git_bundle_b64: commits, full_transcript: transcript }) });
    const text = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${text}`);
    return JSON.parse(text) as { admitted: boolean; bundle_id: string; state: string; reason: string; missing_checks: { name: string; command: string }[] };
  };
  const first = await post([], "");
  const receipts = [];
  for (const check of first.missing_checks) {
    const start = performance.now();
    const { code, out } = await sh(dir, ["bash", "-c", check.command]);
    receipts.push({
      id: `rcp_${id}_${check.name}`, bundle_id: id, check_name: check.name, command: check.command, tree_sha: tree, test_suite_sha: "demo", env_fingerprint: "demo", exit_code: code,
      duration_ms: Math.round(performance.now() - start), log_digest: "", log_tail: out.slice(-2000), runner_id: "agent-computer", trust_tier: "SelfReported", signature: "demo",
    });
  }
  const file = join(dir, ".git/out.bundle");
  await ok(dir, "git", "bundle", "create", "-q", file, `origin/${trunk}..HEAD`);
  return post(receipts, Buffer.from(await Bun.file(file).bytes()).toString("base64"));
}
