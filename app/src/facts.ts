// What the pages of a change say about it: how it stands, who looked at it, and who can do what next.
import { changeLook, type Look } from "./components/words";
import type { Change, Db } from "./rows";

const good = (label: string): Look => ({ label, tone: "success", shape: "done" });
const bad = (label: string): Look => ({ label, tone: "danger", shape: "off" });
const quiet = (label: string): Look => ({ label, tone: "muted", shape: "ring" });

export function factsOf(change: Change, db: Db) {
  const findings = db.findings.by("byChange", change.id);
  const checks = db.checks.by("byChange", change.id).toSorted((one, other) => one.order - other.order);
  const left = findings.filter(({ resolved }) => !resolved).length;
  const failing = checks.filter(({ exitCode }) => exitCode !== 0);
  const approval = db.decisions.by("byChange", change.id).find(({ kind, status }) => kind === "approval" && status === "open");
  const canAct = !db.repos.get(change.repo)?.readOnly;
  return {
    status: changeLook[change.state],
    /** Who found something, or said that there was something. */
    reviewers: [...new Set(findings.map(({ by }) => by))],
    findings: findings.length === 0 ? quiet("Not yet") : left > 0 ? { label: `${left} open`, tone: "warning", shape: "alert" } satisfies Look : good("No findings"),
    person: change.state === "proposed" ? quiet("Waits for you") : change.state === "approved" ? good("You approved") : change.irreversible ? good("Approved") : quiet("Not needed"),
    checks,
    checked: checks.length === 0 ? quiet(change.state === "merged" ? "None" : "After merging") : failing.length > 0 ? bad(`${failing.length} failed`) : good("Passed"),
    branch: change.diverged ? { label: "Behind", tone: "warning", shape: "ring" } satisfies Look : good("Up to date"),
    /** The question that merges it, for changes that wait for a person. */
    approval: canAct ? approval : undefined,
    parked: canAct && change.state === "waiting",
    stuck: canAct && change.state === "needs_hil",
  };
}
