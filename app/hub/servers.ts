// Runs a vein-server for each repo that has no "engine" of its own, and starts it again when it stops.
import type { HubConfig, RepoConfig } from "./config";
import { join, makeFolder, makePrivateFolder } from "./files";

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
  async start(): Promise<void> {
    await makePrivateFolder(this.config.data);
    for (const repo of this.config.repos) {
      if (repo.engine) continue;
      // vein-server doesn't start without this file. While it is empty, nobody's checks count.
      await Bun.$`touch ${this.config.veinServer!.allowedSigners}`.quiet();
      const port = freePort();
      repo.engine = `http://127.0.0.1:${port}`;
      await makeFolder(this.homeOf(repo));
      this.run(repo, port, FIRST_WAIT_MS);
    }
  }

  private homeOf(repo: RepoConfig): string {
    return join(this.config.data, "servers", repo.name);
  }

  private run(repo: RepoConfig, port: number, wait: number): void {
    if (this.stopped) return;
    const { command, allowedSigners, every, quarantineAgent } = this.config.veinServer!;
    const home = this.homeOf(repo);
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
    // The shell adds to the log, and `exec` makes it turn into the server, so that stopping it stops the server.
    const server = Bun.spawn(["sh", "-c", 'exec "$@" >> "$0" 2>&1', log, command, ...args], { stdin: "ignore", stdout: "ignore", stderr: "inherit" });
    this.running.set(repo.name, server);
    void server.exited.then(again);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    for (const wait of this.waits) clearTimeout(wait);
    const servers = [...this.running.values()];
    for (const server of servers) server.kill();
    await Promise.all(servers.map((server) => server.exited));
  }
}
