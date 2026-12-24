// The hub's addresses:
//   /             the app            /sync      its data, for people
//   /api, /mcp    for agents         /r/<repo>  vein-server's API and `git clone`
import type { HubConfig } from "./config";
import { throughGate } from "./gate";
import { serveGit } from "./git";
import { Hub } from "./hub";
import { Keys, type Caller } from "./keys";
import { Mirror } from "./mirror";
import { answerMcp, type Performed } from "./mcp";
import { checked, operations, schemaOf } from "./operations";
import { Refused } from "./refused";
import { Servers } from "./servers";
import { join } from "./files";

const WEB = join(import.meta.dir, "../dist/web");
const SEEN_EVERY_MS = 15_000;
/** The agent that tools are when a person connects them by signing in with Cloudflare. */
const SIGNED_IN_TOOLS = "signed-in-tools";

const say = (status: number, error: string, headers?: Record<string, string>) => Response.json({ error }, { status, headers });

/** Empty when it isn't base64. */
function textFrom(base64: string): string {
  try {
    return new TextDecoder().decode(Uint8Array.fromBase64(base64));
  } catch {
    return "";
  }
}

/** From `Authorization`, as a bearer key or as the password that Git sends. */
function keyIn(request: Request): string | undefined {
  const [scheme = "", value = ""] = (request.headers.get("authorization") ?? "").split(" ");
  if (/^bearer$/i.test(scheme)) return value;
  if (!/^basic$/i.test(scheme)) return undefined;
  const pair = textFrom(value);
  return pair.slice(pair.indexOf(":") + 1);
}

export interface RunningHub {
  hub: Hub;
  mirror: Mirror;
  url: string;
  stop(): Promise<void>;
}

export async function startHub(config: HubConfig): Promise<RunningHub> {
  const servers = new Servers(config);
  await servers.start();
  const hub = new Hub(config, await Keys.open(config.data, config.person));
  const mirror = new Mirror(hub);

  if (config.access?.toolsAudience) hub.keys.addKeyless(SIGNED_IN_TOOLS);

  hub.write((tx) => {
    tx.places.put({ id: "hub", signOutUrl: config.access ? `${config.url}/cdn-cgi/access/logout` : "" });
    // Repos that are no longer in hub.json, and agents that `bun run hub agent` added or removed.
    for (const { id } of tx.repos.all()) if (!hub.repo(id)) tx.repos.delete(id);
    for (const { name, revoked } of hub.keys.agents()) tx.agents.put({ doing: "", lastSeenAt: 0, ...tx.agents.get(name), id: name, revoked });
  });

  /** Shows on the Agents page. Not each call, because every write wakes every window. */
  function seen(name: string, doing?: string): void {
    const before = hub.row("agents", name);
    const now = Date.now();
    const next = doing ?? before?.doing ?? "";
    if (before && !before.revoked && before.doing === next && now - before.lastSeenAt < SEEN_EVERY_MS) return;
    hub.write((tx) => tx.agents.put({ id: name, doing: next, lastSeenAt: now, revoked: false }));
  }

  async function perform(caller: Caller | null, name: string, input: unknown): Promise<Performed> {
    if (caller?.kind !== "agent") throw new Refused(401, "Send an agent's key as a bearer token");
    const found = Object.hasOwn(operations, name) ? operations[name] : undefined;
    if (!found) throw new Refused(404, `There is no ${name}. GET /api lists what there is`);
    seen(caller.name);
    const given = checked(name, found, input);
    const result = await found.run(hub, caller.name, given);
    const task = hub.rows("tasks").find((one) => one.agent === caller.name && one.status === "working");
    seen(caller.name, task?.id ?? "");
    return { result, card: () => found.card?.(hub, caller.name, given, result) };
  }

  async function api(request: Request, name: string): Promise<Response> {
    if (!name && request.method === "GET") {
      return Response.json({
        about: "Vein hosts repos for agents. POST /api/<name> with a JSON object and your key as a bearer token. The same operations are MCP tools at /mcp.",
        loop: ["whoami", "list_tasks", "claim_task", "list_repos, then clone and commit on trunk", "vein land --thread-id <task id>", "ask_human and wait_for_answer when the choice isn't yours", "finish_task"],
        operations: Object.fromEntries(Object.entries(operations).filter(([, { forCards }]) => !forCards).map(([key, one]) => [key, { description: one.description, input: schemaOf(one) }])),
      });
    }
    if (request.method !== "POST") return say(405, "Use POST");
    try {
      const text = await request.text();
      return Response.json((await perform(hub.keys.caller(keyIn(request)), name, text ? JSON.parse(text) : {})).result);
    } catch (error) {
      if (error instanceof Refused) return say(error.status, error.message);
      if (error instanceof SyntaxError) return say(400, "The body isn't JSON");
      throw error;
    }
  }

  async function mcp(request: Request): Promise<Response> {
    if (request.method !== "POST") return say(405, "Use POST");
    const caller = hub.keys.caller(keyIn(request)) ?? (await signedInTool(request));
    if (caller?.kind !== "agent") return say(401, "Send an agent's key as a bearer token", { "WWW-Authenticate": "Bearer" });
    return answerMcp(request, (name, input) => perform(caller, name, input));
  }

  /** An agent and never the person, because the hub can't tell what the person did from what the tool did. */
  async function signedInTool(request: Request): Promise<Caller | null> {
    return hub.keys.isActive(SIGNED_IN_TOOLS) && (await hub.access?.tool(request)) ? { kind: "agent", name: SIGNED_IN_TOOLS } : null;
  }

  async function repoRoute(request: Request, path: string, key: string | undefined): Promise<Response> {
    const caller = hub.keys.caller(key);
    if (!caller) return say(401, "Send your key as a bearer token, or as the password for Git", { "WWW-Authenticate": 'Basic realm="Vein"' });
    const [, name = "", rest = ""] = path.match(/^\/r\/([^/]+)(\/.*)?$/) ?? [];
    const isGit = name.endsWith(".git");
    const repo = hub.repo(isGit ? name.slice(0, -4) : name);
    if (!repo) return say(404, `There is no repo ${name}`);
    if (caller.kind === "agent") seen(caller.name);
    if (isGit) return serveGit(request, repo.git, rest.slice(1));
    try {
      return await throughGate(hub, caller, repo, request, rest);
    } catch (error) {
      return say(502, `vein-server for ${repo.name} didn't answer: ${error instanceof Error ? error.message : error}`);
    }
  }

  async function web(path: string): Promise<Response> {
    const asset = path.match(/^\/(app\.js|styles\.css)$/)?.[1];
    if (asset) return new Response(Bun.file(join(WEB, asset)), { headers: { "Cache-Control": "no-cache" } });
    const page = join(WEB, "index.html");
    if (!(await Bun.file(page).exists())) return new Response("Run `bun run web` to build the app, and load this page again.\n", { status: 503 });
    // Every other address is a page of the app, which finds its own files from the top.
    const html = (await Bun.file(page).text()).replace("<head>", '<head>\n  <base href="/" />');
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" } });
  }

  const listener = Bun.serve({
    port: config.port,
    hostname: config.hostname,
    // Longer than an agent can wait for an answer, and than landing takes.
    idleTimeout: 255,
    maxRequestBodySize: 64 * 1024 * 1024,
    async fetch(request, server) {
      let path = new URL(request.url).pathname;
      if (path === "/health") return Response.json({ status: "ok" });
      if (path.startsWith("/sync/")) return hub.server.fetch(request, server);
      if (path === "/mcp") return mcp(request);
      if (path === "/api" || path.startsWith("/api/")) return api(request, path.slice(5));
      // The vein CLI can't send a header, so its --server has the key in it.
      const inPath = path.match(/^\/as\/([^/]+)(\/r\/.*)$/);
      if (inPath) path = inPath[2]!;
      if (path.startsWith("/r/")) return repoRoute(request, path, inPath?.[1] ?? keyIn(request));
      return web(path);
    },
    error(error) {
      console.error(error);
      return say(500, "Something went wrong in the hub");
    },
    websocket: hub.server.websocket,
  });

  await mirror.readAll();
  mirror.start();
  return {
    hub,
    mirror,
    url: listener.url.toString().replace(/\/$/, ""),
    async stop() {
      await listener.stop(true);
      await mirror.stop();
      await hub.close();
      await servers.stop();
    },
  };
}
