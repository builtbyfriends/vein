// What the app calls things. vein-server's own names stay out of sight.
import type { ChangeState, DecisionKind, TaskStatus } from "../sync";

export type Tone = "info" | "success" | "warning" | "danger" | "muted";
export type Shape = "ring" | "half" | "done" | "alert" | "off";
export interface Look {
  label: string;
  tone: Tone;
  shape: Shape;
}

/** `detail` says what it means for the change, in a sentence. */
export const changeLook: Record<ChangeState, Look & { detail: string }> = {
  admitted: { label: "Checking", tone: "info", shape: "half", detail: "It is on trunk, and Vein is running the central checks." },
  verified: { label: "Passed", tone: "success", shape: "done", detail: "It is on trunk, and the central checks passed." },
  quarantined: { label: "Taken out", tone: "warning", shape: "ring", detail: "The central checks failed, so Vein took it off trunk. An agent can fix it." },
  fixing: { label: "Being fixed", tone: "warning", shape: "half", detail: "It is off trunk while an agent fixes it." },
  re_queued: { label: "Checking again", tone: "info", shape: "half", detail: "The fix is on trunk, and Vein is running the central checks again." },
  needs_hil: { label: "Needs you", tone: "danger", shape: "alert", detail: "Agents couldn't fix it. The question about it is in your inbox." },
  waiting: { label: "Parked", tone: "muted", shape: "ring", detail: "Nobody works on it until you send it back." },
  abandoned: { label: "Dropped", tone: "muted", shape: "off", detail: "It is closed for good." },
  fix_forward: { label: "Broken on trunk", tone: "danger", shape: "alert", detail: "The central checks failed, and it can't be taken out. Releases wait for a fix." },
  proposed: { label: "Open", tone: "success", shape: "ring", detail: "It can't be undone, so it waits for you before it reaches trunk." },
  approved: { label: "Ready to merge", tone: "success", shape: "half", detail: "You approved it. Its agent merges it now." },
  rejected: { label: "Refused", tone: "danger", shape: "off", detail: "It never reached trunk." },
  merged: { label: "Merged", tone: "success", shape: "done", detail: "It is on trunk. It didn't land through Vein, so there are no checks of it here." },
  branch: { label: "On a branch", tone: "info", shape: "half", detail: "Someone works on it, and it isn't on trunk yet." },
};

/** What has to happen with a change. */
export type Section = "Needs you" | "Ready to merge" | "Open" | "Merged" | "Closed";
export const sectionOf: Record<ChangeState, Section> = {
  needs_hil: "Needs you",
  fix_forward: "Needs you",
  approved: "Ready to merge",
  proposed: "Open",
  admitted: "Open",
  re_queued: "Open",
  quarantined: "Open",
  fixing: "Open",
  waiting: "Open",
  branch: "Open",
  verified: "Merged",
  merged: "Merged",
  abandoned: "Closed",
  rejected: "Closed",
};

export const taskLook: Record<TaskStatus, Look> = {
  open: { label: "Open", tone: "muted", shape: "ring" },
  working: { label: "In progress", tone: "warning", shape: "half" },
  done: { label: "Done", tone: "success", shape: "done" },
  closed: { label: "Closed", tone: "muted", shape: "off" },
};

export const kindLook: Record<DecisionKind, Look> = {
  question: { label: "Question", tone: "info", shape: "ring" },
  approval: { label: "Can't be undone", tone: "warning", shape: "alert" },
  escalation: { label: "Couldn't be fixed", tone: "danger", shape: "alert" },
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Empty until the clock runs, and for something that never happened. */
export function ago(now: number, at: number): string {
  if (!now || !at) return "";
  const passed = now - at;
  if (passed < MINUTE) return "now";
  if (passed < HOUR) return `${Math.floor(passed / MINUTE)}m`;
  if (passed < DAY) return `${Math.floor(passed / HOUR)}h`;
  return `${Math.floor(passed / DAY)}d`;
}

export const took = (ms: number): string => (ms < 1000 ? `${ms} ms` : ms < MINUTE ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / MINUTE)} min`);
export const count = (many: number, one: string): string => `${many} ${one}${many === 1 ? "" : "s"}`;
/** Leaves out what is empty. */
export const line = (...parts: (string | false | undefined)[]): string => parts.filter(Boolean).join(" · ");
