#!/usr/bin/env bun
/**
 * Checks a repo that holds only docs, skills or data: JSON parses, each worklog card matches its path and has
 * a title, each SKILL.md has a name and a description, and relative Markdown links point to files.
 * Runs in the repo's checkout: `bun ~/Projects/vein/deploy/bwf/checks/content.ts`.
 */
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const listed = Bun.spawnSync(["git", "ls-files", "-z"]);
if (listed.exitCode !== 0) {
  console.error(listed.stderr.toString());
  process.exit(1);
}
const files = listed.stdout.toString().split("\0").filter((f) => f && existsSync(f));
const errors: string[] = [];

for (const file of files.filter((f) => f.endsWith(".json"))) {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    errors.push(`${file}: invalid JSON: ${error instanceof Error ? error.message : error}`);
    continue;
  }
  const card = /^cards\/(\d{4}-\d{2}-\d{2})\/([^/]+)\.json$/.exec(file);
  if (!card) continue;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    errors.push(`${file}: a card must be an object`);
    continue;
  }
  const fields = value as Record<string, unknown>;
  if (fields.id !== card[2]) errors.push(`${file}: id is ${JSON.stringify(fields.id)}, not the file name`);
  if (fields.date !== card[1]) errors.push(`${file}: date is ${JSON.stringify(fields.date)}, not the folder name`);
  if (typeof fields.title !== "string" || !fields.title.trim()) errors.push(`${file}: title is missing`);
}

for (const file of files.filter((f) => f.endsWith(".md"))) {
  const text = readFileSync(file, "utf8");
  if (basename(file) === "SKILL.md") {
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? "";
    for (const key of ["name", "description"]) {
      if (!new RegExp(`^${key}:[ \\t]*(\\S|\\n[ \\t]+\\S)`, "m").test(front)) errors.push(`${file}: ${key} is missing from the front matter`);
    }
  }
  const prose = text.replace(/^(```|~~~)[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");
  for (const [, target] of prose.matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)) {
    if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target!)) continue;
    const path = decodeURIComponent(target!.split(/[?#]/)[0]!);
    if (path && !existsSync(join(dirname(file), path))) errors.push(`${file}: broken link to ${target}`);
  }
}

for (const error of errors) console.error(error);
console.log(`content check: ${files.length} files, ${errors.length} error(s)`);
process.exit(errors.length > 0 ? 1 : 0);
