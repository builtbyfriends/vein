import { Stack, Surface, Text } from "doomed";

export const MAX_LINES = 400;

const colorOf = (line: string) => (line.startsWith("+") ? "success" : line.startsWith("-") ? "danger" : line.startsWith("@@") ? "info" : undefined);

/** One box for each file. Lines with the same color are one text, which keeps long diffs fast. */
export function Diff({ text }: { text: string }) {
  const lines = text.split("\n");
  const files: { path: string; runs: { color: ReturnType<typeof colorOf>; lines: string[] }[] }[] = [];
  let header = true;
  for (const line of lines.slice(0, MAX_LINES)) {
    if (line.startsWith("diff --git ")) {
      files.push({ path: line.slice(line.lastIndexOf(" b/") + 3), runs: [] });
      header = true;
      continue;
    }
    if (line.startsWith("@@")) header = false;
    const file = files.at(-1);
    if (!file || header) continue;
    const color = colorOf(line);
    const last = file.runs.at(-1);
    if (last && last.color === color) last.lines.push(line);
    else file.runs.push({ color, lines: [line] });
  }
  return (
    <Stack gap="md" label="Diff">
      {files.map((file) => (
        <Surface key={file.path} label={file.path} color="surfaceLow" padding="sm">
          <Stack gap="sm">
            <Text size="sm" mono weight="bold">{file.path}</Text>
            <Stack gap="none">
              {file.runs.map((run, index) => (
                <Text key={index} size="xs" mono color={run.color}>{run.lines.join("\n")}</Text>
              ))}
            </Stack>
          </Stack>
        </Surface>
      ))}
      {lines.length > MAX_LINES && <Text color="muted">{`${lines.length - MAX_LINES} more lines. Clone the repo to read them.`}</Text>}
    </Stack>
  );
}
