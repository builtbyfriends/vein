// The cards that show inside of coding tools, as MCP Apps. Each one is made of blocks, which `card/` draws.
// An agent can put a card together, but what a block says about a change, a task, or a question always comes from the hub.
import type { Act, Block, Card, Row } from "../card/src/blocks";
import { filesOf } from "../src/components/patch";
import { changeLook, count, line, taskLook, type Look } from "../src/components/words";
import type { Change, Decision, Hub, Task } from "./hub";
import { Refused } from "./refused";

const MAX_ROWS = 8;
const MAX_FILES = 15;
const MAX_BLOCKS = 24;
const MAX_LOG = 1500;
const LONG = 4000;

/** Not done yet, so the card asks again. */
const MOVING: Change["state"][] = ["admitted", "re_queued", "quarantined", "fixing", "proposed", "approved", "needs_hil", "fix_forward"];
const BROKEN: Change["state"][] = ["quarantined", "needs_hil", "fix_forward"];

const good = (label: string): Look => ({ label, tone: "success", shape: "done" });
const bad = (label: string): Look => ({ label, tone: "danger", shape: "off" });

const need = <T>(row: T | undefined, what: string): T => {
  if (!row) throw new Refused(404, `There is no ${what}`);
  return row;
};
function changeOf(hub: Hub, id: string) {
  hub.codeIsRead(id);
  return need(hub.row("changes", id), `change ${id}`);
}
const open = (hub: Hub, path: string, label = "Open in Vein"): Act => ({ label, does: "open", what: `${hub.config.url}${path}` });
const say = (label: string, what: string, main = false): Act => ({ label, does: "say", what, main });

const checksOf = (hub: Hub, id: string) => hub.rows("checks").filter((one) => one.changeId === id).sort((a, b) => a.order - b.order);
const findingsOf = (hub: Hub, id: string) => hub.rows("findings").filter((one) => one.changeId === id).sort((a, b) => a.priority.localeCompare(b.priority) || a.at - b.at);

const rows = (title: string, items: Row[]): Block => ({ kind: "rows", title, items: items.slice(0, MAX_ROWS), more: Math.max(0, items.length - MAX_ROWS) });

const changeRow = (hub: Hub, change: Change): Row => ({
  title: change.title,
  detail: line(change.repo, change.agent, `+${change.added} −${change.removed}`),
  look: changeLook[change.state],
  acts: [open(hub, `/changes/${change.id}`, "Open")],
});
const taskRow = (hub: Hub, task: Task): Row => ({
  title: task.title,
  detail: line(task.repo, task.status === "working" && task.agent),
  look: taskLook[task.status],
  acts: [task.status === "open" ? say("Start", `Work on the Vein task “${task.title}” (${task.id}) in ${task.repo}. Claim it first.`) : open(hub, `/tasks/${task.id}`, "Open")],
});
const questionRow = (hub: Hub, { question, repo, agent }: Decision): Row => ({
  title: question,
  detail: line(repo, agent),
  look: { label: "Needs you", tone: "danger", shape: "alert" },
  acts: [open(hub, "/", "Answer")],
});

function checks(hub: Hub, change: Change): Block {
  return rows(
    "Checks",
    checksOf(hub, change.id).map(({ name, central, exitCode, log }) => {
      const failed = exitCode !== 0;
      return {
        title: name,
        detail: central ? "Run by Vein" : `Run by ${change.agent || "the agent"}`,
        look: failed ? bad("Failed") : good("Passed"),
        log: failed ? log.trim().slice(-MAX_LOG) : undefined,
        acts: failed && BROKEN.includes(change.state) ? [say("Fix it", `The check “${name}” failed for the Vein change “${change.title}” (${change.id}). Read it with get_change, fix it, and land the fix.`)] : [],
      };
    }),
  );
}

const findings = (hub: Hub, change: Change): Block =>
  rows(
    "Findings",
    findingsOf(hub, change.id).map(({ id, by, path, line: at, priority, title, resolved }) => ({
      title: `${priority} ${title}`,
      detail: line(`${path}:${at}`, by),
      look: resolved ? good("Resolved") : { label: "Open", tone: "warning", shape: "alert" },
      acts: resolved ? [] : [say("Fix it", `Fix the finding “${title}” (${id}) on ${path}:${at} in the Vein change ${change.id}. get_change has the details.`)],
    })),
  );

function files(change: Change): Block {
  const all = filesOf(change.diff);
  return { kind: "files", change: change.id, items: all.slice(0, MAX_FILES).map(({ path, added, removed, isNew, isGone }) => ({ path, added, removed, isNew, isGone })), more: Math.max(0, change.files - Math.min(all.length, MAX_FILES)) };
}

const decide = (hub: Hub): Block => ({ kind: "acts", items: [{ ...open(hub, "/inbox", "Decide in Vein"), main: true }] });

/**
 * A card can't answer for the person: whatever it sends has the agent's key, and the agent has that too.
 * So an answer to a plain question goes to the chat, and what lets a change land is only decided in Vein.
 */
function question(hub: Hub, { id, kind, question, context, options, recommended, status, answer, note }: Decision, isPart = false): Block[] {
  const isOpen = status === "open";
  // Short, because tools fold cards that are high. All of it is in Vein.
  if (isOpen && isPart && kind !== "question") return [{ kind: "text", text: `**${question}** You can pick: ${options.map(({ label }) => label).join(", ")}.` }, decide(hub)];
  const block: Block = {
    kind: "question", question, context, recommended,
    answer: status === "answered" ? line(answer, note !== answer && note) : status === "withdrawn" ? "No longer open" : "",
    options: options.map(({ label, consequence }) => ({ label, consequence, act: isOpen && kind === "question" ? say(label, `My answer to “${question}” (${id}): ${label}`) : undefined })),
  };
  return isOpen ? kind === "question" ? [block, { kind: "acts", items: [open(hub, "/inbox", "Answer in Vein")] }] : [decide(hub), block] : [block];
}

const filled = (block: Block) => !(block.kind === "rows" || block.kind === "files") || block.items.length > 0;

export function changeCard(hub: Hub, id: string): Card {
  const change = changeOf(hub, id);
  const decision = hub.rows("decisions").find((one) => one.changeId === id && one.status === "open");
  const look = changeLook[change.state];
  return {
    title: change.title,
    detail: line(change.repo, change.agent, count(change.files, "file"), `+${change.added} −${change.removed}`),
    look,
    link: `${hub.config.url}/changes/${id}`,
    blocks: [...(decision ? question(hub, decision, true) : [{ kind: "text", text: look.detail } satisfies Block]), checks(hub, change), findings(hub, change), files(change)].filter(filled),
    again: { name: "show_change", arguments: { change: id } },
    live: MOVING.includes(change.state),
  };
}

export function questionCard(hub: Hub, id: string): Card {
  const decision = need(hub.row("decisions", id), `question ${id}`);
  const isOpen = decision.status === "open";
  return {
    title: `A question from ${decision.agent || "Vein"}`,
    detail: decision.repo,
    look: isOpen ? { label: "Needs you", tone: "warning", shape: "alert" } : decision.status === "answered" ? good("Answered") : { label: "Closed", tone: "muted", shape: "off" },
    link: `${hub.config.url}/inbox`,
    blocks: question(hub, decision),
    again: { name: "show_question", arguments: { question: id } },
    live: isOpen,
  };
}

export function workCard(hub: Hub, repo?: string): Card {
  if (repo) need(hub.row("repos", repo), `repo ${repo}`);
  const here = <T extends { repo: string }>(all: T[]) => all.filter((one) => !repo || one.repo === repo);
  const changes = here(hub.rows("changes")).sort((a, b) => b.landedAt - a.landedAt);
  const tasks = here(hub.rows("tasks")).filter(({ status }) => status === "open" || status === "working").sort((a, b) => b.updatedAt - a.updatedAt);
  const questions = here(hub.rows("decisions")).filter(({ status }) => status === "open").sort((a, b) => a.askedAt - b.askedAt);
  const moving = changes.filter(({ state }) => MOVING.includes(state));
  const blocks = [
    rows("Needs you", questions.map((one) => questionRow(hub, one))),
    rows("In progress", moving.map((one) => changeRow(hub, one))),
    rows("Tasks", tasks.map((one) => taskRow(hub, one))),
    rows("Landed", changes.filter(({ state }) => state === "verified" || state === "merged").slice(0, 5).map((one) => changeRow(hub, one))),
  ].filter(filled);
  return {
    title: repo ? `Work in ${repo}` : "Work in every repo",
    detail: line(count(questions.length, "decision"), count(moving.length, "open change"), count(tasks.length, "task")),
    link: hub.config.url,
    blocks: blocks.length > 0 ? blocks : [{ kind: "text", text: "Nothing is going on here." }],
    again: { name: "show_work", arguments: repo ? { repo } : {} },
    live: true,
  };
}

/** The code of one file of a change, for a card that someone opens it in. */
export function patchOf(hub: Hub, id: string, path: string): { path: string; diff: string } {
  const { diff } = changeOf(hub, id);
  const part = diff.split(/^(?=diff --git )/m).find((one) => filesOf(one).some((file) => file.path === path));
  return { path, diff: need(part, `file ${path} in this change`) };
}

// What an agent can put in a card of its own, by the name of the block.

type Given = Record<string, unknown>;
const wrong = (message: string) => new Refused(400, message);

function words(given: Given, key: string, max = 200): string {
  const value = given[key];
  if (typeof value !== "string" || !value.trim()) throw wrong(`A ${given.type} block needs "${key}"`);
  if (value.length > max) throw wrong(`"${key}" of a ${given.type} block can have up to ${max} characters`);
  return value;
}
const optional = (given: Given, key: string) => (given[key] === undefined ? undefined : words(given, key));
function many(given: Given, key: string, max: number): unknown[] {
  const value = given[key];
  if (!Array.isArray(value) || value.length === 0 || value.length > max) throw wrong(`"${key}" of a ${given.type} block must be a list of 1 to ${max}`);
  return value;
}
const items = (given: Given, max: number) =>
  many(given, "items", max).map((one) => {
    if (typeof one !== "object" || one === null) throw wrong(`Each of the "items" of a ${given.type} block must be an object`);
    return { ...one, type: given.type } as Given;
  });
const cells = (given: Given, value: unknown, width?: number): string[] => {
  if (!Array.isArray(value) || (width !== undefined && value.length !== width)) throw wrong(`Each row of a ${given.type} block must have as many cells as there are columns`);
  return value.map((cell) => String(cell ?? "").slice(0, 200));
};

interface Kind {
  /** For the agent. */
  about: string;
  make(hub: Hub, given: Given): Block[];
}
const kinds: Record<string, Kind> = {
  text: { about: "{text} in Markdown", make: (_, one) => [{ kind: "text", text: words(one, "text", LONG) }] },
  facts: { about: "{items: [{label, value}]} for a few key values", make: (_, one) => [{ kind: "facts", items: items(one, 12).map((fact) => ({ label: words(fact, "label", 60), value: String(fact.value ?? "").slice(0, 120) })) }] },
  table: {
    about: "{columns: [text], rows: [[cell]]}",
    make: (_, one) => {
      const columns = cells(one, many(one, "columns", 6));
      return [{ kind: "table", columns, rows: many(one, "rows", 50).map((row) => cells(one, row, columns.length)) }];
    },
  },
  bars: {
    about: "{title, items: [{label, value}], unit?} to compare numbers from 0 up",
    make: (_, one) => {
      const unit = optional(one, "unit");
      return [{
        kind: "bars", title: words(one, "title"),
        items: items(one, 20).map((bar) => {
          const value = bar.value;
          if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw wrong('Each "value" of a bars block must be a number from 0 up');
          return { label: words(bar, "label", 60), value, says: `${value.toLocaleString("en")}${unit ? ` ${unit}` : ""}` };
        }),
      }];
    },
  },
  choices: { about: "{items: [text]} as buttons that write that text to the chat for the person", make: (_, one) => [{ kind: "acts", items: many(one, "items", 5).map((text) => say(words({ type: "choices", text }, "text", 60), String(text))) }] },
  change: { about: "{id} for how a change is doing", make: (hub, one) => [rows("", [changeRow(hub, changeOf(hub, words(one, "id")))])] },
  checks: { about: "{id} for the checks of a change", make: (hub, one) => [checks(hub, changeOf(hub, words(one, "id")))] },
  findings: { about: "{id} for the findings on a change", make: (hub, one) => [findings(hub, changeOf(hub, words(one, "id")))] },
  files: { about: "{id} for the files of a change, with their code", make: (hub, one) => [files(changeOf(hub, words(one, "id")))] },
  question: { about: "{id} for a question that was asked with ask_human", make: (hub, one) => question(hub, need(hub.row("decisions", words(one, "id")), `question ${one.id}`)) },
  tasks: {
    about: "{repo?} for the open tasks",
    make: (hub, one) => {
      const repo = optional(one, "repo");
      return [rows("Tasks", hub.rows("tasks").filter((task) => (task.status === "open" || task.status === "working") && (!repo || task.repo === repo)).sort((a, b) => b.updatedAt - a.updatedAt).map((task) => taskRow(hub, task)))];
    },
  },
  changes: {
    about: "{repo?} for the latest changes",
    make: (hub, one) => {
      const repo = optional(one, "repo");
      return [rows("Changes", hub.rows("changes").filter((change) => !repo || change.repo === repo).sort((a, b) => b.landedAt - a.landedAt).map((change) => changeRow(hub, change)))];
    },
  },
};
/** These come from the hub, and can change while the card shows. */
const LIVE = ["change", "checks", "findings", "files", "question", "tasks", "changes"];

export const BLOCKS_SCHEMA = {
  type: "array",
  minItems: 1,
  maxItems: MAX_BLOCKS,
  items: { type: "object", properties: { type: { type: "string", enum: Object.keys(kinds) } }, required: ["type"], additionalProperties: true },
};
export const BLOCKS_ABOUT = `The blocks, from top to bottom. By type: ${Object.entries(kinds).map(([name, { about }]) => `${name} ${about}`).join("; ")}. ${LIVE.join(", ")} show what Vein knows and stay up to date, so use those over writing the same thing yourself`;

export function viewCard(hub: Hub, agent: string, title: string, given: Given[]): Card {
  return {
    title,
    detail: `Put together by ${agent}`,
    link: hub.config.url,
    blocks: given.flatMap((one) => kinds[String(one.type)]!.make(hub, one)),
    again: { name: "show_view", arguments: { title, blocks: given } },
    live: given.some(({ type }) => LIVE.includes(String(type))),
  };
}

export function blocksIn(value: unknown): Given[] {
  const known = (one: any) => typeof one === "object" && one !== null && Object.hasOwn(kinds, String(one.type));
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_BLOCKS) throw wrong(`"blocks" must be a list of 1 to ${MAX_BLOCKS} blocks`);
  if (!value.every(known)) throw wrong(`The "type" of each block must be one of ${Object.keys(kinds).join(", ")}`);
  return value;
}
