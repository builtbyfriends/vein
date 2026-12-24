// Connects the card to the coding tool around it, as an MCP App (specification of 2026-01-26).
// It runs before the app, because the app has to start in a page where some things aren't there.
import type { Card } from "./src/blocks";

interface Out {
  n: number;
  does: "say" | "read";
  what: string;
  path: string;
}
interface Doomed {
  state(): { state: { card: { out: Out[] } } };
  agent: { act(step: { type: "action"; name: string; input: unknown }): unknown };
}

const VERSION = "2026-01-26";
const SOON = 5_000;
const LATER = 30_000;
/** After this many times, a card that nobody looks at again stops asking. */
const OFTEN = 24;
const MOST = 80;

/** All cards share one address in some tools, and none of them should show what another one saved. */
Object.defineProperty(window, "indexedDB", { value: undefined });

const waiting = new Map<number, { resolve(result: any): void; reject(error: Error): void }>();
let lastId = 0;
const send = (message: object) => parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
const tell = (method: string, params: object = {}) => send({ method, params });
const ask = (method: string, params: object): Promise<any> =>
  new Promise((resolve, reject) => {
    waiting.set(++lastId, { resolve, reject });
    send({ id: lastId, method, params });
  });

const doomed = () => (window as unknown as { __doomed: Doomed }).__doomed;
const act = (name: string, input: object) => void doomed().agent.act({ type: "action", name: `card.${name}`, input });

let card: Card | undefined;
let asked = 0;
let timer = 0;

/** Shows what a tool gave back. */
function show(result: { structuredContent?: unknown; content?: { text?: string }[]; isError?: boolean }): void {
  const given = result.structuredContent as Card | undefined;
  if (result.isError || !Array.isArray(given?.blocks)) return act("fail", { problem: result.content?.[0]?.text?.slice(0, 300) || "Vein sent nothing to show." });
  card = given;
  act("show", { json: JSON.stringify(given) });
}

/** Asks for the card again while something in it can change. */
function plan(): void {
  clearTimeout(timer);
  if (!card?.live || document.hidden || asked >= MOST) return;
  timer = window.setTimeout(refresh, asked < OFTEN ? SOON : LATER);
}
async function refresh(): Promise<void> {
  asked++;
  try {
    show(await ask("tools/call", card!.again));
    plan();
  } catch {
    // This tool doesn't let a card ask. It keeps what it shows.
  }
}

async function copy(text: string): Promise<"copied" | "lost"> {
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    // Most tools don't give a card the clipboard, but this old way works in some of them.
    const area = document.body.appendChild(document.createElement("textarea"));
    area.value = text;
    area.select();
    const isCopied = document.execCommand("copy");
    area.remove();
    return isCopied ? "copied" : "lost";
  }
}

async function say(what: string): Promise<void> {
  try {
    const result = await ask("ui/message", { role: "user", content: [{ type: "text", text: what }] });
    if (result?.isError) throw new Error("Refused");
    act("told", { what, how: "sent" });
    asked = 0;
    plan();
  } catch {
    act("told", { what, how: await copy(what) });
  }
}

async function read(change: string, path: string): Promise<void> {
  let diff = "";
  try {
    diff = (await ask("tools/call", { name: "read_patch", arguments: { change, path } })).structuredContent?.diff ?? "";
  } catch {}
  act("code", { change, path, diff });
}

let done = 0;
/** Does what the app asked for since the last time. */
function follow(): void {
  for (const { n, does, what, path } of doomed().state().state.card.out) {
    if (n <= done) continue;
    done = n;
    void (does === "say" ? say(what) : read(what, path));
  }
}
for (const event of ["click", "keydown", "keyup"]) addEventListener(event, () => setTimeout(follow));

window.open = (url) => {
  if (url) ask("ui/open-link", { url: String(url) }).catch(() => copy(String(url)));
  return null;
};

const suit = (context: { theme?: string } = {}) => {
  if (context.theme === "light" || context.theme === "dark") act("theme", { theme: context.theme });
};

addEventListener("message", ({ source, data }) => {
  if (source !== parent || data?.jsonrpc !== "2.0") return;
  const { id, method, params, result, error } = data;
  if (!method) {
    const one = waiting.get(id);
    waiting.delete(id);
    return error ? one?.reject(new Error(error.message)) : one?.resolve(result);
  }
  if (method === "ui/notifications/tool-result") {
    asked = 0;
    show(params);
    plan();
  } else if (method === "ui/notifications/tool-cancelled") act("fail", { problem: "This was stopped before Vein answered." });
  else if (method === "ui/notifications/host-context-changed") suit(params);
  else if (method === "ui/resource-teardown") {
    clearTimeout(timer);
    send({ id, result: {} });
  } else if (method === "ping") send({ id, result: {} });
  else if (id !== undefined) send({ id, error: { code: -32601, message: `There is no ${method}` } });
});

addEventListener("visibilitychange", () => {
  if (!document.hidden) asked = 0;
  plan();
});

// The app starts before this event.
addEventListener("DOMContentLoaded", async () => {
  const app = document.getElementById("app")!;
  const { hostContext } = await ask("ui/initialize", { appInfo: { name: "vein-card", version: "0.1.0" }, appCapabilities: { availableDisplayModes: ["inline"] }, protocolVersion: VERSION });
  suit(hostContext);
  tell("ui/notifications/initialized");
  new ResizeObserver(() => tell("ui/notifications/size-changed", { height: Math.ceil(app.getBoundingClientRect().height) })).observe(app);
});
