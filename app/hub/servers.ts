// Runs a vein-server for each repo that has no "engine" of its own, and starts it again when it stops.
import { appendFileSync, closeSync, mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import type { HubConfig, RepoConfig } from "./config";

const FIRST_WAIT_MS = 1000;
const LONGEST_WAIT_MS = 60_000;
/** One that ran this long was fine, so the next wait is short again. */
const STEADY_MS = 60_000;

/** Asks the system for a port that nobody uses. */
function freePort(): number {
  const probe = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  probe.stop(true);
  return probe.port;
}

export class Servers {
  private readonly running = new Map<string, Bun.Subprocess>();
  private readonly waits = new Set<ReturnType<typeof setTimeout>>();
  private stopped = false;

  constructor(private readonly config: HubConfig) {}

  /** Gives each repo without an address one, and starts what answers there. */
  start(): void {
    mkdirSync(this.config.data, { recursive: true, mode: 0o700 });
    for (const repo of this.config.repos) {
      if (repo.engine) continue;
      // vein-server doesn't start without this file. While it is empty, nobody's checks count.
      appendFileSync(this.config.veinServer!.allowedSigners, "");
      const port = freePort();
      repo.engine = `http://127.0.0.1:${port}`;
      this.run(repo, port, FIRST_WAIT_MS);
    }
  }

  private run(repo: RepoConfig, port: number, wait: number): void {
    if (this.stopped) return;
    const { command, allowedSigners, every, quarantineAgent } = this.config.veinServer!;
    const home = join(this.config.data, "servers", repo.name);
    mkdirSync(home, { recursive: true });
    const log = join(home, "server.log");
    const args = [
      "--port", String(port), "--db", join(home, "vein.sqlite"), "--repo", repo.git, "--config", repo.train, "--allowed-signers", allowedSigners,
      "--scratch", join(home, "scratch"), "--interval", String(every), "--runner-id", `${repo.name}-central`,
      ...(quarantineAgent ? ["--quarantine-agent", quarantineAgent] : []),
    ];
    const startedAt = Date.now();
    const again = () => {
      this.running.delete(repo.name);
      if (this.stopped) return;
      const next = Date.now() - startedAt > STEADY_MS ? FIRST_WAIT_MS : wait;
      console.error(`${repo.name}: its vein-server stopped. Starting it again in ${next / 1000} s. See ${log}`);
      const timer = setTimeout(() => {
        this.waits.delete(timer);
        this.run(repo, port, Math.min(next * 2, LONGEST_WAIT_MS));
      }, next);
      this.waits.add(timer);
    };
    const output = openSync(log, "a");
    try {
      const server = Bun.spawn([command, ...args], { stdin: "ignore", stdout: output, stderr: output });
      this.running.set(repo.name, server);
      void server.exited.then(again);
    } catch (error) {
      console.error(`${repo.name}: ${error instanceof Error ? error.message : error}`);
      again();
    } finally {
      closeSync(output);
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    for (const wait of this.waits) clearTimeout(wait);
    const servers = [...this.running.values()];
    for (const server of servers) server.kill();
    await Promise.all(servers.map((server) => server.exited));
  }
}
