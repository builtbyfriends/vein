// The HTTP API of one repo's vein-server. The names follow core/src/types.blood.
import type { ChangeState } from "../src/sync";

export interface EngineBundle {
  id: string;
  domain: string;
  commit_sha: string;
  irreversible: boolean;
  entangled: boolean;
  fix_attempts: number;
  max_fix_attempts: number;
  receipt_diverged: boolean;
  context: { thread_id: string; intent: string; transcript_preview: string; author: string; agent: string };
  state: string;
}

export interface EngineReceipt {
  id: string;
  check_name: string;
  command: string;
  exit_code: number;
  duration_ms: number;
  log_tail: string;
  runner_id: string;
  trust_tier: string;
}

export interface EngineStatus {
  domains: { domain: string; lkgr_sha: string; pending_count: number; quarantined_count: number; fix_forward_count: number; needs_hil_count: number }[];
  /** Why it doesn't match GitHub, when it says so. */
  problem?: string;
}

export type EngineAction = "ClaimFix" | "FixPassed" | "FixFailed" | "EscalateHil" | "ParkWaiting" | "ResumeFromWait" | "Abandon";

/** Blood writes the name of an enum's case. Its database and its docs use snake case. */
export const snake = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();

export const stateOf = (bundle: EngineBundle) => snake(bundle.state) as ChangeState | "pending_admission";

export class Engine {
  readonly readOnly: boolean = false;

  constructor(readonly url: string) {}

  status = () => this.json<EngineStatus>("/train/status");
  quarantine = () => this.json<EngineBundle[]>("/quarantine");
  bundle = (id: string) => this.json<{ bundle: EngineBundle; receipts: EngineReceipt[] }>(`/bundles/${encodeURIComponent(id)}`);
  transition = (id: string, action: EngineAction, note: string) =>
    this.json<EngineBundle>(`/quarantine/${encodeURIComponent(id)}/transition`, { action, note });

  /** Passes a request on as it is. */
  forward(method: string, path: string, body?: string): Promise<Response> {
    return fetch(`${this.url}${path}`, {
      method,
      body,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      // Landing runs Git, and a tick can run every central check.
      signal: AbortSignal.timeout(method === "GET" ? 10_000 : 600_000),
    });
  }

  protected async json<T>(path: string, body?: unknown): Promise<T> {
    const response = await this.forward(body === undefined ? "GET" : "POST", path, body === undefined ? undefined : JSON.stringify(body));
    const text = await response.text();
    if (!response.ok) throw new Error(`vein-server said ${response.status} to ${path}: ${text.slice(0, 300)}`);
    return JSON.parse(text) as T;
  }
}
