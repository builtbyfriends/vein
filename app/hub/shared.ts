// A vein-server with many repos, which other people and tools also use. The hub only reads it.
import { Engine, type EngineBundle, type EngineStatus } from "./engine";

/** A bundle that isn't there now is unlikely to turn up. */
const MISSING_FOR_MS = 600_000;
/** Long enough that a server in trouble isn't asked over and over. */
const FAILED_FOR_MS = 5_000;
const MAX_KEPT = 1000;

interface SharedRepo {
  repo: string;
  last_sync_error?: string;
  domains: EngineStatus["domains"];
}
type SharedBundle = EngineBundle & { repo: string };
type Detail = Awaited<ReturnType<Engine["bundle"]>> & { bundle: SharedBundle };

export class ReadOnly extends Error {
  constructor() {
    super("The hub only reads this repo. Use its own vein-server to change it");
  }
}

class NoSuchRepo extends Error {}

/** Asks for everything at most once in a while, for all repos together. */
export class SharedServer {
  private readonly kept = new Map<string, { until: number; answer: Promise<any> }>();

  constructor(
    readonly url: string,
    private readonly token: string,
    private readonly keepMs: number,
  ) {}

  /** The body, or undefined if there is no such thing. */
  get<T>(path: string): Promise<T | undefined> {
    const now = Date.now();
    const last = this.kept.get(path);
    if (last && last.until > now) return last.answer;
    if (this.kept.size >= MAX_KEPT) for (const [key, { until }] of this.kept) if (until <= now) this.kept.delete(key);
    const entry = { until: now + this.keepMs, answer: this.ask<T>(path) };
    this.kept.set(path, entry);
    entry.answer.then(
      (body) => {
        if (body === undefined) entry.until = now + MISSING_FOR_MS;
      },
      () => {
        entry.until = Math.min(entry.until, Date.now() + FAILED_FOR_MS);
      },
    );
    return entry.answer;
  }

  private async ask<T>(path: string): Promise<T | undefined> {
    if (!this.token) throw new Error("There is no token for the shared vein-server");
    const response = await fetch(this.url + path, { headers: { Authorization: `Bearer ${this.token}` }, redirect: "error", signal: AbortSignal.timeout(20_000) });
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`The shared vein-server said ${response.status} to ${path}`);
    return (await response.json()) as T;
  }
}

/** One repo of it. The server's own answers mix all repos, so each one is cut down to this repo first. */
export class SharedEngine extends Engine {
  override readonly readOnly = true;

  constructor(
    private readonly server: SharedServer,
    private readonly repo: string,
  ) {
    super(server.url);
  }

  override status = async (): Promise<EngineStatus> => {
    const found = (await this.server.get<SharedRepo[]>("/repos"))?.find(({ repo }) => repo === this.repo);
    if (!found) throw new NoSuchRepo(`The shared vein-server doesn't have ${this.repo}`);
    return { domains: found.domains, // Git repeats the address that it used, which can have a token in it.
      problem: found.last_sync_error?.replace(/\/\/[^/@\s]+@/g, "//") || undefined };
  };

  override quarantine = async (): Promise<EngineBundle[]> => ((await this.server.get<SharedBundle[]>("/quarantine")) ?? []).filter(({ repo }) => repo === this.repo);

  override bundle = async (id: string): Promise<Detail> => {
    const detail = await this.server.get<Detail>(`/bundles/${encodeURIComponent(id)}`);
    if (detail?.bundle.repo !== this.repo) throw new Error(`There is no bundle ${id} in ${this.repo}`);
    return detail;
  };

  override transition = async (): Promise<EngineBundle> => {
    throw new ReadOnly();
  };

  /** Never passes anything on as it is. */
  override async forward(method: string, path: string): Promise<Response> {
    if (method !== "GET") throw new ReadOnly();
    if (path === "/health") return Response.json({ status: "ok" });
    if (path === "/train/status") {
      return this.status().then(
        (status) => Response.json(status),
        (error: unknown) => {
          if (error instanceof NoSuchRepo) return Response.json({ error: error.message }, { status: 404 });
          throw error;
        },
      );
    }
    if (path === "/quarantine") return Response.json(await this.quarantine());
    const [, kind, id = "", rest] = path.split("/");
    const missing = () => Response.json({ error: `Not found: GET ${path}` }, { status: 404 });
    let wanted: string;
    try {
      wanted = decodeURIComponent(id);
    } catch {
      return missing();
    }
    const detail = await this.bundle(wanted).catch(() => undefined);
    if (!detail) return missing();
    if (kind === "bundles" && rest === undefined) return Response.json(detail);
    if (kind !== "quarantine" || rest !== "handoff") return missing();
    const handoff = await this.server.get(`/quarantine/${encodeURIComponent(wanted)}/handoff`);
    return handoff ? Response.json(handoff) : missing();
  }
}
