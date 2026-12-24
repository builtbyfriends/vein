import { Divider, Stack, Surface, Text } from "doomed";
import { Count } from "./bits";
import { filesOf, type FilePatch, type Kind } from "./patch";

const MAX_LINES = 400;

const COLORS = { add: "success", drop: "danger", same: undefined } as const;
const SIGNS = { add: "+", drop: "-", same: " " } as const;

interface Part {
  kind: Kind;
  lines: string[];
}
/** Lines that changed in the same way are one part, which keeps long diffs fast. */
function partsOf(file: FilePatch, most: number): Part[] {
  const parts: Part[] = [];
  let left = most;
  for (const [index, { lines }] of file.hunks.entries()) {
    if (index > 0 && left > 0) parts.push({ kind: "same", lines: ["⋯"] });
    for (const { kind, text } of lines.slice(0, left)) {
      const last = parts.at(-1);
      if (last?.kind === kind) last.lines.push(SIGNS[kind] + text);
      else parts.push({ kind, lines: [SIGNS[kind] + text] });
    }
    left = Math.max(0, left - lines.length);
  }
  return parts;
}
const lengthOf = (file: FilePatch) => file.hunks.reduce((sum, { lines }) => sum + lines.length, 0);

export function Diff({ text }: { text: string }) {
  const files = filesOf(text);
  let before = 0;
  const shown = files.flatMap((file) => {
    const left = MAX_LINES - before;
    before += lengthOf(file);
    return left > 0 ? [{ file, parts: partsOf(file, left) }] : [];
  });
  return (
    <Stack gap="md" label="Diff">
      {shown.map(({ file, parts }) => (
        <Surface key={file.path} label={file.path} padding="none" radius="md">
          <Stack gap="none">
            <Surface color="surface" padding="sm" radius="md" border="none">
              <Stack direction="row" start={<Text size="xs" mono weight="medium">{file.path}</Text>} end={<Count added={file.added} removed={file.removed} />} />
            </Surface>
            <Divider />
            {parts.map((part, index) => (
              <Surface key={index} color={COLORS[part.kind] ?? "surface"} padding="xs" radius="none" border="none">
                <Text size="xs" mono color={part.kind === "same" ? "muted" : "text"}>{part.lines.join("\n")}</Text>
              </Surface>
            ))}
            {/* Keeps the last block clear of the round corners. */}
            <Surface color="surface" padding="xs" radius="md" border="none" />
          </Stack>
        </Surface>
      ))}
      {before > MAX_LINES && <Text size="sm" color="muted">{`${before - MAX_LINES} more lines. Clone the repo to read them.`}</Text>}
    </Stack>
  );
}
