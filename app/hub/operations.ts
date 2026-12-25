// Everything that an agent can do besides landing. The HTTP API and the MCP server both come from this list.
import { PRIORITIES } from "../src/sync";
import type { Card } from "../card/src/blocks";
import { BLOCKS_ABOUT, BLOCKS_SCHEMA, blocksIn, changeCard, patchOf, questionCard, viewCard, workCard } from "./cards";
import type { Hub, Decision, Task, Change } from "./hub";
import { Refused } from "./refused";

type Kind = "string" | "number" | "boolean" | "options" | "blocks";
interface Input {
  type: Kind;
  description: string;
  optional?: boolean;
  /** Longest text. */
  max?: number;
}

export interface Operation {
  description: string;
  input: Record<string, Input>;
  run(hub: Hub, agent: string, input: any): unknown;
  /** What the person sees of it, in tools that show cards. */
  card?(hub: Hub, agent: string, input: any, result: any): Card;
  /** It only looks, so a tool doesn't have to ask the person first. */
  looks?: boolean;
  /** Only a card needs this. Agents don't see it. */
  forCards?: boolean;
}

const operation = (description: string, input: Record<string, Input>, run: Operation["run"], card?: Operation["card"]): Operation => ({ description, input, run, card });
/** Only there to show a card. The agent gets what the card says, without the parts that are only for people. */
const shows = (description: string, input: Record<string, Input>, card: (hub: Hub, agent: string, input: any) => Card): Operation => ({
  description: `Shows the person ${description} In a tool without cards, tell them what it returns.`,
  input,
  card,
  looks: true,
  run: (hub, agent, given) => {
    const { title, detail, look, link, blocks } = card(hub, agent, given);
    return { title, detail, status: look?.label, link, shows: blocks.flatMap(saysOf) };
  },
});
function saysOf(block: Card["blocks"][number]): string[] {
  if (block.kind === "rows") return block.items.map(({ look, title, detail }) => `${block.title && `${block.title}: `}${title} (${look.label}${detail && `, ${detail}`})`);
  if (block.kind === "files") return block.items.map(({ path, added, removed }) => `${path} +${added} −${removed}`);
  if (block.kind === "question") return [`${block.question} ${block.answer || `Open: ${block.options.map(({ label }) => label).join(", ")}`}`];
  // The agent wrote the others, except for a sentence on how a change is doing.
  return block.kind === "text" ? [block.text] : [];
}
const id = (description: string): Input => ({ type: "string", description, max: 200 });
const LONG = 20_000;

const need = <T>(row: T | undefined, what: string): T => {
  if (!row) throw new Refused(404, `There is no ${what}`);
  return row;
};
const taskOf = (hub: Hub, taskId: string) => need(hub.row("tasks", taskId), `task ${taskId}`);

function mine(hub: Hub, agent: string, taskId: string): Task {
  const task = taskOf(hub, taskId);
  if (task.status !== "working" || task.agent !== agent) {
    throw new Refused(409, task.status === "working" ? `${task.agent} has this task` : `This task is ${task.status}. Claim it first`);
  }
  return task;
}

const decisionFor = ({ id, status, question, answer, note, choice, taskId, changeId }: Decision) => ({ id, status, question, answer, note, choice, task: taskId, change: changeId });
const taskFor = ({ id, repo, title, status, agent }: Task) => ({ id, repo, title, status, agent });
const changeFor = ({ id, repo, title, state, agent, taskId, domain, commitSha }: Change) => ({ id, repo, title, state, agent, task: taskId, domain, commit: commitSha });

export const operations: Record<string, Operation> = {
  whoami: operation("Your name, the tasks you have, and your open questions. Start here after a restart.", {}, (hub, agent) => ({
    agent,
    person: hub.config.person,
    tasks: hub.rows("tasks").filter((task) => task.agent === agent && task.status === "working").map(taskFor),
    questions: hub.rows("decisions").filter((one) => one.agent === agent && one.status === "open").map(decisionFor),
  })),

  list_repos: operation("The repos here, with how to clone each one and land on it.", {}, (hub) =>
    hub.rows("repos").map(({ id, description, trunk, cloneUrl, engineOnline, readOnly }) => ({
      repo: id,
      description,
      trunk,
      clone: cloneUrl,
      land: `vein land --server ${hub.config.url}/as/$VEIN_KEY/r/${id} --config <train.json> --sign-key <key> --thread-id <task id> --intent "<what and why>" --auto-check --sync`,
      accepts_landings: engineOnline && !readOnly,
    })),
  ),

  list_tasks: operation(
    "Tasks, newest first.",
    { repo: { ...id("Only this repo"), optional: true }, status: { ...id("open, working, done, or closed. open unless you say otherwise"), optional: true } },
    (hub, _agent, { repo, status }) =>
      hub
        .rows("tasks")
        .filter((task) => task.status === (status?.trim() || "open") && (!repo || task.repo === repo))
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 100)
        .map(taskFor),
  ),

  get_task: operation("A task with everything that was said and decided about it.", { task: id("The task's id") }, (hub, _agent, { task: taskId }) => {
    const task = taskOf(hub, taskId);
    return {
      ...taskFor(task),
      body: task.body,
      history: hub
        .rows("events")
        .filter((event) => event.taskId === taskId)
        .sort((a, b) => a.at - b.at)
        .map(({ at, actor, text, body }) => ({ at: new Date(at).toISOString(), actor, text, body })),
      questions: hub.rows("decisions").filter((one) => one.taskId === taskId).map(decisionFor),
      changes: hub.rows("changes").filter((change) => change.taskId === taskId).map(changeFor),
    };
  }),

  create_task: operation(
    "Opens a task for any agent to claim. Use it for work that you found and won't do now.",
    { repo: id("The repo's name"), title: { type: "string", description: "What should be true when it is done", max: 200 }, body: { type: "string", description: "What an agent needs to know to start", max: LONG, optional: true } },
    (hub, agent, { repo, title, body = "" }) => {
      need(hub.row("repos", repo), `repo ${repo}`);
      const now = Date.now();
      const task: Task = { id: hub.id("task"), repo, title, body, status: "open", agent: "", createdBy: agent, createdAt: now, updatedAt: now };
      hub.write((tx) => {
        tx.tasks.put(task);
        hub.log(tx, { repo, taskId: task.id, actor: agent, text: "opened this task" });
      });
      return taskFor(task);
    },
  ),

  claim_task: operation("Takes an open task, so that no other agent works on it.", { task: id("The task's id") }, (hub, agent, { task: taskId }) => {
    const task = taskOf(hub, taskId);
    if (task.status === "working" && task.agent === agent) return taskFor(task);
    if (task.status !== "open") throw new Refused(409, task.status === "working" ? `${task.agent} has this task` : `This task is ${task.status}`);
    return change(hub, agent, task, { status: "working", agent }, "claimed this task");
  }),

  release_task: operation("Gives a task back, for another agent to claim.", { task: id("The task's id"), why: { type: "string", description: "What the next agent should know", max: LONG } }, (hub, agent, { task, why }) =>
    change(hub, agent, mine(hub, agent, task), { status: "open", agent: "" }, "gave this task back", why),
  ),

  note_task: operation("Writes a note on a task. People and other agents can read it.", { task: id("The task's id"), text: { type: "string", description: "The note", max: LONG } }, (hub, agent, { task, text }) =>
    change(hub, agent, taskOf(hub, task), {}, "wrote", text),
  ),

  finish_task: operation("Marks your task as done. Land its change first.", { task: id("The task's id"), summary: { type: "string", description: "What changed, in a sentence or two", max: LONG } }, (hub, agent, { task, summary }) =>
    change(hub, agent, mine(hub, agent, task), { status: "done" }, "finished this task", summary),
  ),

  ask_human: operation(
    "Asks a person to decide. Only use it when the choice is theirs: it changes what they get, it can't be undone, or you lack something only they know. Then call wait_for_answer.",
    {
      question: { type: "string", description: "One question, readable without any other context", max: 300 },
      context: { type: "string", description: "What they need to know to choose, in a few sentences", max: 4000, optional: true },
      options: { type: "options", description: "Up to 4 choices, each with a short label and what happens if they pick it", optional: true },
      recommended: { type: "number", description: "The index of the option that you would pick", optional: true },
      task: { ...id("The task that this is about"), optional: true },
      repo: { ...id("The repo, if there is no task"), optional: true },
    },
    (hub, agent, { question, context = "", options = [], recommended = -1, task: taskId, repo }) => {
      const task = taskId ? taskOf(hub, taskId) : undefined;
      if (repo) need(hub.row("repos", repo), `repo ${repo}`);
      if (hub.rows("decisions").filter((one) => one.agent === agent && one.status === "open").length >= 5) {
        throw new Refused(429, "You already have 5 open questions. Wait for an answer first");
      }
      const decision = hub.write((tx) =>
        hub.ask(
          tx,
          { id: hub.id("ask"), kind: "question", repo: task?.repo ?? repo ?? "", taskId: task?.id ?? "", changeId: "", agent, question, context, diff: "", options, recommended: options[recommended] ? recommended : -1 },
          "asked a question",
        ),
      );
      return decisionFor(decision);
    },
    (hub, _agent, _input, { id }) => questionCard(hub, id),
  ),

  wait_for_answer: operation(
    "Waits for a person's answer and returns the question. If its status is still open, call this again.",
    { question: id("The question's id"), seconds: { type: "number", description: "How long to wait, up to 50. 25 unless you say otherwise", optional: true } },
    async (hub, agent, { question, seconds = 25 }) => {
      const read = () => {
        const decision = need(hub.row("decisions", question), `question ${question}`);
        if (decision.agent !== agent) throw new Refused(403, "Another agent asked this");
        return decision;
      };
      read();
      await hub.answered(question, Math.min(Math.max(seconds, 0), 50) * 1000);
      return decisionFor(read());
    },
  ),

  withdraw_question: operation("Takes back a question that no longer matters, or that the person answered in the chat.", { question: id("The question's id") }, (hub, agent, { question }) => {
    const decision = need(hub.row("decisions", question), `question ${question}`);
    if (decision.agent !== agent || decision.kind !== "question") throw new Refused(403, "You can only withdraw your own questions");
    if (decision.status !== "open") throw new Refused(409, `This question is ${decision.status}`);
    hub.write((tx) => tx.decisions.patch(question, { status: "withdrawn" }));
    hub.wake(question);
    return decisionFor(hub.row("decisions", question)!);
  }),

  list_changes: operation(
    "Changes that landed, newest first.",
    { repo: { ...id("Only this repo"), optional: true }, state: { ...id("Only this state, such as quarantined"), optional: true } },
    (hub, _agent, { repo, state }) =>
      hub
        .rows("changes")
        .filter((one) => (!repo || one.repo === repo) && (!state || one.state === state))
        .sort((a, b) => b.landedAt - a.landedAt)
        .slice(0, 100)
        .map(changeFor),
  ),

  get_change: operation("A change with its diff, its checks, and the conversation that it came from.", { change: id("The change's id") }, (hub, _agent, { change: changeId }) => {
    hub.codeIsRead(changeId);
    const found = need(hub.row("changes", changeId), `change ${changeId}`);
    return {
      ...changeFor(found),
      attempts: found.attempts,
      max_attempts: found.maxAttempts,
      irreversible: found.irreversible,
      checks: hub.rows("checks").filter((check) => check.changeId === changeId).map(({ name, command, central, exitCode, log }) => ({ name, command, central, exit_code: exitCode, log })),
      findings: hub.rows("findings").filter((one) => one.changeId === changeId).map(({ id, by, path, line, priority, title, body, resolved }) => ({ id, by, path, line, priority, title, body, resolved })),
      notes: hub.rows("notes").filter((one) => one.changeId === changeId).sort((a, b) => a.at - b.at).map(({ by, path, line, findingId, text }) => ({ by, path, line, finding: findingId, text })),
      diff: found.diff,
      transcript: found.transcript,
    };
  }),

  write_chapter: operation(
    "Adds a chapter to the guide of a change, which is the order for a person to read it in. Write one for each idea, from the one that the others need.",
    {
      change: id("The change's id"),
      title: { type: "string", description: "The idea, in a few words", max: 100 },
      text: { type: "string", description: "What to know before reading these files, in one or two short paragraphs. [[words|path]] links to a file", max: 4000 },
      files: { type: "string", description: "The paths of its files, one on each line, in the order to read them", max: LONG },
    },
    (hub, agent, { change: changeId, title, text, files }) => {
      const found = need(hub.row("changes", changeId), `change ${changeId}`);
      if (found.agent !== agent) throw new Refused(403, `${found.agent} writes the guide of this change`);
      const order = hub.rows("chapters").filter((one) => one.changeId === changeId).length;
      const chapter = { id: `${changeId}:chapter:${order}`, changeId, order, title, text, files: String(files).split("\n").map((path) => path.trim()).filter(Boolean) };
      hub.write((tx) => tx.chapters.put(chapter));
      return { chapter: order + 1, title };
    },
  ),

  report_finding: operation(
    "Reports a problem that you found in a change, on a line of it.",
    {
      change: id("The change's id"),
      path: { type: "string", description: "The file", max: 1000 },
      line: { type: "number", description: "The line in the new file. The last one, if there are more" },
      start: { type: "number", description: "The first line, if there are more", optional: true },
      priority: { ...id(`${PRIORITIES.join(", ")}. P0 is the worst`) },
      title: { type: "string", description: "What goes wrong, in one sentence", max: 200 },
      body: { type: "string", description: "When it happens, and what would fix it", max: LONG },
    },
    (hub, agent, { change: changeId, path, line, start = line, priority, title, body }) => {
      need(hub.row("changes", changeId), `change ${changeId}`);
      if (!PRIORITIES.includes(priority)) throw new Refused(400, `"priority" must be one of ${PRIORITIES.join(", ")}`);
      const finding = { id: hub.id("find"), changeId, by: agent, at: Date.now(), path, start, line, priority, title, body, resolved: false };
      hub.write((tx) => tx.findings.put(finding));
      return { finding: finding.id };
    },
  ),

  resolve_finding: operation("Marks a finding as fixed, or as not a problem. For the agent that reported it, and the one whose change it is.", { finding: id("The finding's id"), why: { type: "string", description: "What fixed it, or why it isn't a problem", max: LONG } }, (hub, agent, { finding, why }) => {
    const { changeId, path, line, by } = need(hub.row("findings", finding), `finding ${finding}`);
    const owner = hub.row("changes", changeId)?.agent;
    if (agent !== by && agent !== owner) throw new Refused(403, `Only ${by}${owner && owner !== by ? ` or ${owner}` : ""} can resolve this`);
    hub.write((tx) => {
      tx.findings.patch(finding, { resolved: true });
      tx.notes.put({ id: hub.id("note"), changeId, by: agent, at: Date.now(), path, line, findingId: finding, text: why });
    });
    return { finding, resolved: true };
  }),

  note_change: operation(
    "Writes to the people who read a change. get_change has what they wrote. Leave out the path to talk about the whole change.",
    {
      change: id("The change's id"),
      text: { type: "string", description: "The note", max: LONG },
      path: { type: "string", description: "The file", max: 1000, optional: true },
      line: { type: "number", description: "The line in the new file", optional: true },
      finding: { ...id("The finding that this is about"), optional: true },
    },
    (hub, agent, { change: changeId, text, path = "", line = 0, finding = "" }) => {
      need(hub.row("changes", changeId), `change ${changeId}`);
      const note = { id: hub.id("note"), changeId, by: agent, at: Date.now(), path, line, findingId: finding, text };
      hub.write((tx) => tx.notes.put(note));
      return { note: note.id };
    },
  ),

  show_change: shows("a change: how it is doing, its checks, findings, and files with their code. Use it after you land something, and when they ask about a change.", { change: id("The change's id") }, (hub, _agent, { change }) => changeCard(hub, change)),

  show_work: shows("what is going on: what needs them, open changes, tasks to start, and what landed.", { repo: { ...id("Only this repo"), optional: true } }, (hub, _agent, { repo }) => workCard(hub, repo)),

  show_question: shows("a question that was asked before. ask_human already shows a new one.", { question: id("The question's id") }, (hub, _agent, { question }) => questionCard(hub, question)),

  show_view: shows(
    "a card that you put together yourself, for when none of the others fits: a summary of a day, a comparison, a plan with choices.",
    { title: { type: "string", description: "What the card is about", max: 120 }, blocks: { type: "blocks", description: BLOCKS_ABOUT } },
    (hub, agent, { title, blocks }) => viewCard(hub, agent, title, blocks),
  ),

  read_patch: {
    ...operation("The code of one file of a change.", { change: id("The change's id"), path: { type: "string", description: "The file", max: 1000 } }, (hub, _agent, { change, path }) => patchOf(hub, change, path)),
    looks: true,
    forCards: true,
  },
};

function change(hub: Hub, agent: string, task: Task, fields: Partial<Task>, text: string, body = "") {
  hub.write((tx) => {
    tx.tasks.patch(task.id, { ...fields, updatedAt: Date.now() });
    hub.log(tx, { repo: task.repo, taskId: task.id, actor: agent, text, body });
  });
  return taskFor(hub.row("tasks", task.id)!);
}

/** Returns the input with only what the operation knows, or throws what is wrong with it. */
export function checked(name: string, { input: shape }: Operation, input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new Refused(400, `${name} takes a JSON object`);
  const given = input as Record<string, unknown>;
  const unknown = Object.keys(given).find((key) => !Object.hasOwn(shape, key));
  if (unknown) throw new Refused(400, `${name} has no "${unknown}". It takes ${Object.keys(shape).join(", ") || "nothing"}`);
  const out: Record<string, unknown> = {};
  for (const [key, { type, optional, max }] of Object.entries(shape)) {
    const value = given[key];
    if (value === undefined || value === null) {
      if (optional) continue;
      throw new Refused(400, `${name} needs "${key}"`);
    }
    if (type === "options" || type === "blocks") {
      out[key] = type === "blocks" ? blocksIn(value) : optionsIn(name, value);
      continue;
    }
    if (typeof value !== type || (type === "number" && !Number.isFinite(value))) throw new Refused(400, `"${key}" must be a ${type}`);
    if (typeof value === "string") {
      if (!value.trim() && !optional) throw new Refused(400, `"${key}" is empty`);
      if (max && value.length > max) throw new Refused(400, `"${key}" can have up to ${max} characters`);
    }
    out[key] = value;
  }
  return out;
}

function optionsIn(name: string, value: unknown): { label: string; consequence: string }[] {
  const fits = (one: any) => typeof one?.label === "string" && one.label.trim() && one.label.length <= 60 && typeof (one.consequence ?? "") === "string" && (one.consequence ?? "").length <= 300;
  if (!Array.isArray(value) || value.length > 4 || !value.every(fits)) {
    throw new Refused(400, `${name} takes up to 4 options, such as {"label": "Keep both", "consequence": "Old links still work"}. A label has up to 60 characters`);
  }
  return value.map(({ label, consequence }) => ({ label, consequence: consequence ?? "" }));
}

/** For MCP clients and for `GET /api`. */
export function schemaOf({ input }: Operation) {
  const option = { type: "object", properties: { label: { type: "string" }, consequence: { type: "string" } }, required: ["label"] };
  return {
    type: "object",
    properties: Object.fromEntries(
      Object.entries(input).map(([key, { type, description }]) => [key, type === "options" ? { type: "array", maxItems: 4, items: option, description } : type === "blocks" ? { ...BLOCKS_SCHEMA, description } : { type, description }]),
    ),
    required: Object.keys(input).filter((key) => !input[key]!.optional),
    additionalProperties: false,
  };
}
