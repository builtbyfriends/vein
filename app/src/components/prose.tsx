// Text that people and agents write. It knows headings, lists, and code, and shows everything else as it is.
import { Stack, Surface, Text } from "doomed";

type Block = { kind: "text" | "heading" | "item" | "code"; text: string };

export function blocksOf(source: string): Block[] {
  const blocks: Block[] = [];
  let code: string[] | undefined;
  let open = false;
  for (const line of source.split("\n")) {
    if (line.trimStart().startsWith("```")) {
      if (code) blocks.push({ kind: "code", text: code.join("\n") });
      code = code ? undefined : [];
      open = false;
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    const plain = line.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/<\/?[a-z][^>]*>/gi, "").replace(/`([^`]+)`/g, "$1");
    if (!plain.trim()) {
      open = false;
      continue;
    }
    const heading = plain.match(/^#{1,6}\s+(.*)/);
    const item = plain.match(/^\s*[-*•]\s+(.*)/);
    if (heading) blocks.push({ kind: "heading", text: heading[1]! });
    else if (item) blocks.push({ kind: "item", text: item[1]! });
    else if (open) blocks[blocks.length - 1]!.text += `\n${plain}`;
    else blocks.push({ kind: "text", text: plain });
    open = !heading;
  }
  if (code) blocks.push({ kind: "code", text: code.join("\n") });
  return blocks;
}

export function Prose({ children }: { children: string }) {
  return (
    <Stack gap="sm">
      {blocksOf(children).map(({ kind, text }, index) =>
        kind === "code" ? (
          <Plain key={index} label="Code">{text}</Plain>
        ) : kind === "heading" ? (
          <Text key={index} size="lg" role="heading">{text}</Text>
        ) : kind === "item" ? (
          <Stack key={index} direction="row" gap="sm">
            <Text color="muted">•</Text>
            <Stack width="fill"><Text>{text}</Text></Stack>
          </Stack>
        ) : (
          <Text key={index}>{text}</Text>
        ),
      )}
    </Stack>
  );
}

/** Output, code, or a conversation, exactly as it was. */
export function Plain({ label, children }: { label: string; children: string }) {
  return (
    <Surface label={label} color="surfaceLow" padding="sm" radius="md">
      <Text size="sm" mono>{children}</Text>
    </Surface>
  );
}
