// The MCP server at /mcp. It speaks the version without a handshake (2026-07-28) and the ones before it.
// Some of its tools have a card, which tools for coding show to the person as an MCP App.
import type { Card } from "../card/src/blocks";
import { join } from "./files";
import { operations, schemaOf } from "./operations";
import { Refused } from "./refused";

const STATELESS = "2026-07-28";
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const CARD_URI = "ui://vein/card.html";
const CARD_TYPE = "text/html;profile=mcp-app";
const CARD_FILE = join(import.meta.dir, "../dist/card.html");
const NO_CARD = '<!doctype html><title>Vein</title><p style="font: 13px system-ui; color: gray">Run `bun run web` in the hub to see this card.</p>';

const SERVER = { name: "vein", version: "0.1.0" };
const META = "io.modelcontextprotocol";
const CAPABILITIES = { tools: {}, resources: {}, extensions: { [`${META}/ui`]: { mimeTypes: [CARD_TYPE] } } };
const INSTRUCTIONS =
  "Vein hosts repos for agents, in place of GitHub. There are no pull requests: a change lands on trunk with `vein land`, and Vein takes it out if it breaks something. " +
  "Call whoami, claim a task, land, and ask a person only when the choice is theirs. " +
  "To let the person see something, use show_change after landing, show_work for an overview, and show_view for anything else. " +
  "When they answer a question of ask_human in the chat, go by that and call withdraw_question. What lets a change land is only decided in Vein.";

export interface Performed {
  result: unknown;
  card(): Card | undefined;
}

class Failure extends Error {
  constructor(
    readonly status: number,
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
  }
}

/** Header values that aren't plain text come as `=?base64?…?=`. */
function headerOf(request: Request, name: string): string | null {
  const value = request.headers.get(name);
  const encoded = value?.match(/^=\?base64\?(.*)\?=$/)?.[1];
  if (encoded === undefined) return value;
  try {
    return new TextDecoder().decode(Uint8Array.fromBase64(encoded));
  } catch {
    return null;
  }
}

/** Whether this request is of the version without a handshake. Its headers have to say the same as its body. */
function isStateless(request: Request, method: string, params: any): boolean {
  const version = params?._meta?.[`${META}/protocolVersion`];
  const header = request.headers.get("mcp-protocol-version");
  if (version === undefined && header !== STATELESS) return false;
  const named = method === "tools/call" ? params.name : method === "resources/read" ? params.uri : undefined;
  const pairs = [["MCP-Protocol-Version", version], ["Mcp-Method", method], ...(named === undefined ? [] : [["Mcp-Name", named]])];
  for (const [name, value] of pairs) if (headerOf(request, name) !== value) throw new Failure(400, -32020, `Header mismatch: ${name} doesn't say what the body does`);
  if (version !== STATELESS) throw new Failure(400, -32022, "Unsupported protocol version", { supported: [STATELESS], requested: version });
  return true;
}

const tools = () =>
  Object.entries(operations).map(([name, one]) => ({
    name,
    description: one.description,
    inputSchema: schemaOf(one),
    ...(one.looks && { annotations: { readOnlyHint: true } }),
    ...(one.card && { _meta: { ui: { resourceUri: CARD_URI } } }),
    ...(one.forCards && { _meta: { ui: { visibility: ["app"] } } }),
  }));

async function call(perform: (name: string, input: unknown) => Promise<Performed>, params: any) {
  try {
    const { result, card } = await perform(String(params.name), params.arguments ?? {});
    const shown = operations[params.name]!.forCards ? result : card();
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], ...(shown ? { structuredContent: shown } : {}) };
  } catch (error) {
    if (error instanceof Refused) return { content: [{ type: "text", text: error.message }], isError: true };
    throw error;
  }
}

async function read(uri: unknown) {
  if (uri !== CARD_URI) throw new Failure(200, -32602, `There is no ${uri}`);
  const file = Bun.file(CARD_FILE);
  // The card has all its code in it, so it needs nothing from any address.
  return { contents: [{ uri, mimeType: CARD_TYPE, text: (await file.exists()) ? await file.text() : NO_CARD, _meta: { ui: { csp: {}, prefersBorder: true } } }] };
}

export async function answerMcp(request: Request, perform: (name: string, input: unknown) => Promise<Performed>): Promise<Response> {
  let id: unknown = null;
  try {
    let message: any;
    try {
      message = await request.json();
    } catch {
      throw new Failure(400, -32700, "The body isn't JSON");
    }
    if (typeof message?.method !== "string") throw new Failure(400, -32600, "Send one JSON-RPC request");
    if (message.id === undefined) return new Response(null, { status: 202 });
    id = message.id;
    const { method } = message;
    const params = message.params ?? {};
    const stateless = isStateless(request, method, params);
    /** `ttlMs` is for how long a client may keep it. */
    const answer = (result: object, ttlMs?: number) => {
      const more = stateless && { resultType: "complete", _meta: { [`${META}/serverInfo`]: SERVER }, ...(ttlMs !== undefined && { ttlMs, cacheScope: "private" }) };
      return Response.json({ jsonrpc: "2.0", id, result: { ...result, ...more } });
    };
    if (stateless && method === "server/discover") return answer({ supportedVersions: [STATELESS], capabilities: CAPABILITIES, instructions: INSTRUCTIONS }, 60_000);
    if (!stateless && method === "initialize") {
      return answer({ protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0], capabilities: CAPABILITIES, serverInfo: SERVER, instructions: INSTRUCTIONS });
    }
    if (!stateless && method === "ping") return answer({});
    if (method === "tools/list") return answer({ tools: tools() }, 60_000);
    if (method === "tools/call") return answer(await call(perform, params));
    if (method === "resources/list") return answer({ resources: [{ uri: CARD_URI, name: "Vein card", mimeType: CARD_TYPE }] }, 60_000);
    if (method === "resources/templates/list") return answer({ resourceTemplates: [] }, 60_000);
    if (method === "resources/read") return answer(await read(params.uri), 0);
    throw new Failure(stateless ? 404 : 200, -32601, `There is no ${method}`);
  } catch (error) {
    if (!(error instanceof Failure)) throw error;
    const { status, code, message, data } = error;
    return Response.json({ jsonrpc: "2.0", id, error: { code, message, data } }, { status });
  }
}
