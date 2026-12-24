import { Divider, Stack, Surface, Text } from "doomed";

export const MAX_LINES = 400;

type Kind = "success" | "danger" | undefined;
interface Part {
  kind: Kind;
  lines: string[];
}
interface FileDiff {
  path: string;
  added: number;
  removed: number;
  parts: Part[];
}

/** Lines that changed in the same way are one part, which keeps long diffs fast. */
export function filesOf(lines: readonly string[]): FileDiff[] {
  const files: FileDiff[] = [];
  let header = true;
  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      files.push({ path: line.slice(line.lastIndexOf(" b/") + 3), added: 0, removed: 0, parts: [] });
      header = true;
      continue;
    }
    const file = files.at(-1);
    if (!file) continue;
    if (line.startsWith("@@")) {
      if (!header) file.parts.push({ kind: undefined, lines: ["⋯"] });
      header = false;
      continue;
    }
    if (header || line.startsWith("\\")) continue;
    const kind: Kind = line.startsWith("+") ? "success" : line.startsWith("-") ? "danger" : undefined;
    if (kind === "success") file.added++;
    if (kind === "danger") file.removed++;
    const last = file.parts.at(-1);
    if (last && last.kind === kind) last.lines.push(line);
    else file.parts.push({ kind, lines: [line] });
  }
  return files;
}

export function Diff({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <Stack gap="md" label="Diff">
      {filesOf(lines.slice(0, MAX_LINES)).map((file) => (
        <Surface key={file.path} label={file.path} padding="none" radius="md">
          <Stack gap="none">
            <Surface color="surface" padding="sm" radius="md" border="none">
              <Stack direction="row" start={<Text size="sm" mono weight="medium">{file.path}</Text>} end={<Count added={file.added} removed={file.removed} />} />
            </Surface>
            <Divider />
            {file.parts.map((part, index) => (
              <Surface key={index} color={part.kind ?? "surface"} padding="xs" radius="none" border="none">
                <Text size="sm" mono color={part.kind ? "text" : "muted"}>{part.lines.join("\n")}</Text>
              </Surface>
            ))}
            {/* Keeps the last block clear of the round corners. */}
            <Surface color="surface" padding="xs" radius="md" border="none" />
          </Stack>
        </Surface>
      ))}
      {lines.length > MAX_LINES && <Text color="muted">{`${lines.length - MAX_LINES} more lines. Clone the repo to read them.`}</Text>}
    </Stack>
  );
}

export function Count({ added, removed }: { added: number; removed: number }) {
  return (
    <Stack direction="row" gap="xs">
      <Text size="sm" mono color="success">{`+${added}`}</Text>
      <Text size="sm" mono color="danger">{`−${removed}`}</Text>
    </Stack>
  );
}
