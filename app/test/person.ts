import type { AppTest } from "doomed/test";

/** Clicks an input and types into it key by key, as a person does. */
export function write(t: AppTest, input: string, text: string): void {
  t.click(input);
  for (const key of text) t.key(key);
}

/** Opens a page of a change from the list of reviews. */
export function openChange(t: AppTest, title: string, page: "Overview" | "Guide" | "Diff" = "Overview"): void {
  t.click("Reviews");
  t.click(title);
  if (page !== "Overview") t.click(page);
}
