// What the app calls things. vein-server's own names stay out of sight.
import type { ChangeState, DecisionKind, TaskStatus } from "../sync";

type Signal = "info" | "success" | "warning" | "danger";
interface Look {
  label: string;
  color: Signal | undefined;
  /** What it means for the change, in a sentence. */
  detail: string;
}

export const changeLook: Record<ChangeState, Look> = {
  admitted: { label: "Checking", color: "info", detail: "It is on trunk, and Vein is running the central checks." },
  verified: { label: "Passed", color: "success", detail: "It is on trunk, and the central checks passed." },
  quarantined: { label: "Taken out", color: "warning", detail: "The central checks failed, so Vein took it off trunk. An agent can fix it." },
  fixing: { label: "Being fixed", color: "warning", detail: "It is off trunk while an agent fixes it." },
  re_queued: { label: "Checking again", color: "info", detail: "The fix is on trunk, and Vein is running the central checks again." },
  needs_hil: { label: "Needs you", color: "danger", detail: "Agents couldn't fix it. The question about it is in your inbox." },
  waiting: { label: "Parked", color: undefined, detail: "Nobody works on it until you send it back." },
  abandoned: { label: "Dropped", color: undefined, detail: "It is closed for good." },
  fix_forward: { label: "Broken on trunk", color: "danger", detail: "The central checks failed, and it can't be taken out. Releases wait for a fix." },
  rejected: { label: "Refused", color: "danger", detail: "It never reached trunk." },
};

export const taskLook: Record<TaskStatus, Omit<Look, "detail">> = {
  open: { label: "Open", color: "info" },
  working: { label: "In progress", color: "warning" },
  done: { label: "Done", color: "success" },
  closed: { label: "Closed", color: undefined },
};

export const kindLabel: Record<DecisionKind, string> = { question: "Question", approval: "Can't be undone", escalation: "Couldn't be fixed" };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Empty until the clock runs, and for something that never happened. */
export function ago(now: number, at: number): string {
  if (!now || !at) return "";
  const passed = now - at;
  if (passed < MINUTE) return "just now";
  if (passed < HOUR) return `${Math.floor(passed / MINUTE)} min ago`;
  if (passed < DAY) return `${Math.floor(passed / HOUR)} h ago`;
  const days = Math.floor(passed / DAY);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export const took = (ms: number): string => (ms < 1000 ? `${ms} ms` : ms < MINUTE ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / MINUTE)} min`);
export const count = (many: number, one: string): string => `${many} ${one}${many === 1 ? "" : "s"}`;
/** Leaves out what is empty. */
export const line = (...parts: (string | false | undefined)[]): string => parts.filter(Boolean).join(" · ");
