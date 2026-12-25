import type { AppTest } from "doomed/test";

/** Clicks an input and types into it key by key, as a person does. */
export function write(t: AppTest, input: string, text: string): void {
  t.click(input);
  for (const key of text) t.key(key);
}

/** Opens a page of a change from the timeline. */
export function openChange(t: AppTest, title: string, page: "Overview" | "Guide" | "Diff" = "Overview"): void {
  t.click("Timeline");
  t.click(`Started: ${title}`);
  if (page !== "Overview") t.click(page);
}

/** The time in src/api.ts. */
export const AT = 1_798_000_000_000;

/** A change that only Git knows, from `minutes` ago. */
export const merged = (id: string, repo: string, title: string, minutes: number) => ({
  id, repo, domain: "", title, body: "", state: "merged", agent: "dev", author: "dev", taskId: "", commitSha: `${id}000000`, irreversible: false, entangled: false, diverged: false, attempts: 0, maxAttempts: 0,
  landedAt: AT - minutes * 60_000, branch: "", startedAt: 0, unread: false, added: 1, removed: 0, files: 1, diff: "", transcript: "",
});

/** Adds rows on the server, and lets the app hear about it. */
export function add(t: AppTest, table: string, rows: Record<string, unknown>[]): void {
  t.server = { ...t.server, [table]: [...t.server[table]!, ...rows] };
  t.pull();
}
