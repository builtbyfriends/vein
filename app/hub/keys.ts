// Who may use the hub. The person has one key and each agent has its own, so an agent can't answer its own questions.
import { Database } from "bun:sqlite";
import { join, makePrivateFolder } from "./files";

export type Caller = { kind: "person"; name: string } | { kind: "agent"; name: string };

const hash = (key: string) => new Bun.CryptoHasher("sha256").update(key).digest();
const secret = () => crypto.getRandomValues(new Uint8Array(24)).toBase64({ alphabet: "base64url" });

export class Keys {
  private readonly db: Database;

  /** Makes the person's key if there is none yet. */
  static async open(data: string, person: string): Promise<Keys> {
    await makePrivateFolder(data);
    const file = Bun.file(join(data, "person.key"));
    if (!(await file.exists())) await Bun.write(file, `vein_person_${secret()}\n`, { mode: 0o600 });
    await Bun.$`chmod 600 ${file.name!}`.quiet();
    return new Keys(data, person, (await file.text()).trim());
  }

  private constructor(
    data: string,
    private readonly person: string,
    readonly personKey: string,
  ) {
    this.db = new Database(join(data, "hub.sqlite"));
    this.db.run("PRAGMA journal_mode = WAL");
    this.db.run("PRAGMA busy_timeout = 5000");
    this.db.run("CREATE TABLE IF NOT EXISTS agents (name TEXT PRIMARY KEY, key_hash TEXT UNIQUE NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)");
    // vein only knows what the agent said its name is. The hub knows which key landed a change.
    this.db.run("CREATE TABLE IF NOT EXISTS landings (repo TEXT NOT NULL, bundle_id TEXT NOT NULL, agent TEXT NOT NULL, PRIMARY KEY (repo, bundle_id))");
  }

  checkName(name: string): void {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(name)) throw new Error("An agent's name has up to 40 lowercase letters, numbers, and dashes");
    if (name === this.person.toLowerCase()) throw new Error("That is the person's name");
  }

  /** Returns the key. It can't be shown again, because the hub only keeps its hash. */
  addAgent(name: string): string {
    this.checkName(name);
    const key = `vein_agent_${secret()}`;
    this.db.run("INSERT INTO agents (name, key_hash) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET key_hash = excluded.key_hash, revoked = 0", [name, hash(key).toHex()]);
    return key;
  }

  /** For tools that sign in without a key. Stays revoked if a person revoked it. */
  addKeyless(name: string): void {
    this.checkName(name);
    this.db.run("INSERT OR IGNORE INTO agents (name, key_hash) VALUES (?, ?)", [name, hash(secret()).toHex()]);
  }

  isActive(name: string): boolean {
    return this.agents().some((agent) => agent.name === name && !agent.revoked);
  }

  revokeAgent(name: string): boolean {
    return this.db.run("UPDATE agents SET revoked = 1 WHERE name = ?", [name]).changes > 0;
  }

  agents(): { name: string; revoked: boolean }[] {
    return this.db
      .query<{ name: string; revoked: number }, []>("SELECT name, revoked FROM agents ORDER BY name")
      .all()
      .map(({ name, revoked }) => ({ name, revoked: revoked === 1 }));
  }

  caller(key: string | null | undefined): Caller | null {
    if (!key) return null;
    if (crypto.timingSafeEqual(hash(key), hash(this.personKey))) return { kind: "person", name: this.person };
    const row = this.db.query<{ name: string }, [string]>("SELECT name FROM agents WHERE key_hash = ? AND revoked = 0").get(hash(key).toHex());
    return row ? { kind: "agent", name: row.name } : null;
  }

  recordLanding(repo: string, bundleId: string, agent: string): void {
    this.db.run("INSERT OR IGNORE INTO landings (repo, bundle_id, agent) VALUES (?, ?, ?)", [repo, bundleId, agent]);
  }

  landedBy(repo: string, bundleId: string): string | undefined {
    return this.db.query<{ agent: string }, [string, string]>("SELECT agent FROM landings WHERE repo = ? AND bundle_id = ?").get(repo, bundleId)?.agent;
  }

  close(): void {
    this.db.close();
  }
}
