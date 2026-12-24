// Text that people and agents write. It knows headings, lists, links, and code, and shows everything else as it is.
import { Link, Press, Stack, Surface, Text, type TextSize } from "doomed";

type Block = { kind: "text" | "title" | "heading" | "item" | "code"; text: string };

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
    const plain = line.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/<\/?[a-z][^>]*>/gi, "");
    if (!plain.trim()) {
      open = false;
      continue;
    }
    const title = plain.match(/^(#{1,6})\s+(.*)/);
    const item = plain.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
    if (title) blocks.push({ kind: title[1]!.length < 3 ? "title" : "heading", text: title[2]! });
    else if (item) blocks.push({ kind: "item", text: item[1]! });
    else if (open) blocks[blocks.length - 1]!.text += ` ${plain.trim()}`;
    else blocks.push({ kind: "text", text: plain });
    open = !title;
  }
  if (code) blocks.push({ kind: "code", text: code.join("\n") });
  return blocks;
}

type Style = "plain" | "bold" | "code" | "link";
interface Part {
  text: string;
  style: Style;
  to?: string;
}
const MARKS = /`([^`]+)`|\*\*(.+?)\*\*|\[\[([^\]|]+)\|([^\]]+)\]\]|\[([^\]]+)\]\(([^)\s]+)\)/;

export function partsOf(text: string, style: Style = "plain"): Part[] {
  const found = MARKS.exec(text);
  if (!found) return text ? [{ text: text.replace(/(^|\s)[_*](\S.*?\S|\S)[_*](?=\W|$)/g, "$1$2"), style }] : [];
  const [all, code, bold, words, path, label, url] = found;
  const inside: Part[] = code !== undefined ? [{ text: code, style: "code" }] : bold !== undefined ? partsOf(bold, "bold") : [{ text: (words ?? label)!, style: "link", to: path ?? url }];
  return [...partsOf(text.slice(0, found.index), style), ...inside, ...partsOf(text.slice(found.index + all.length), style)];
}

/** What must stay on one line: a word with the code and the punctuation that touch it. */
function unitsOf(parts: readonly Part[]): Part[][] {
  const units: Part[][] = [[]];
  for (const part of parts) {
    if (part.style === "code" || part.style === "link") {
      units.at(-1)!.push(part);
      continue;
    }
    part.text.split(/\s+/).forEach((word, index) => {
      if (index > 0) units.push([]);
      if (word) units.at(-1)!.push({ ...part, text: word });
    });
  }
  return units.filter((unit) => unit.length > 0);
}

interface Look {
  size?: TextSize;
  color?: "muted";
  bold?: boolean;
  onFile?: (path: string) => void;
}

/** A paragraph. A `Text` has one look, so a paragraph with more of them is a row of its words. */
export function Words({ children, size = "md", color, bold, onFile }: Look & { key?: string | number; children: string }) {
  const parts = partsOf(children);
  if (parts.every(({ style }) => style === "plain")) return <Text size={size} color={color} weight={bold ? "medium" : undefined}>{parts.map(({ text }) => text).join("")}</Text>;
  const draw = ({ text, style, to = "" }: Part, index: number, space: string) =>
    style === "code" ? (
      <Stack key={index} direction="row" gap="none">
        <Surface color="surfaceHigh" border="strong" padding={{ x: size === "md" ? 4 : 3, y: 0 }} radius="sm"><Text size="xs" mono>{text}</Text></Surface>
        {space && <Text size={size}>{space}</Text>}
      </Stack>
    ) : style === "link" ? (
      <Stack key={index} direction="row" gap="none">
        {onFile && !/^\w+:/.test(to) ? (
          <Press label={text} variant="ghost" flush onPress={() => onFile(to)}><Text size={size} line="under">{text}</Text></Press>
        ) : (
          <Link label={text} href={to}>{text}</Link>
        )}
        {space && <Text size={size}>{space}</Text>}
      </Stack>
    ) : (
      <Text key={index} size={size} color={color} weight={bold || style === "bold" ? "medium" : undefined}>{text + space}</Text>
    );
  return (
    <Stack direction="row" gap="none" label={parts.map(({ text }) => text).join("")}>
      {unitsOf(parts).map((unit, index) =>
        unit.length === 1 ? draw(unit[0]!, index, "\u00a0") : <Stack key={index} direction="row" gap="none">{unit.map((part, inside) => draw(part, inside, inside === unit.length - 1 ? "\u00a0" : ""))}</Stack>,
      )}
    </Stack>
  );
}

/** Puts each block with the ones before it, or starts a new group with it. */
const grouped = (blocks: Block[], isWith: (block: Block, before: Block) => boolean): Block[][] =>
  blocks.reduce<Block[][]>((groups, block) => {
    const group = groups.at(-1);
    if (group && isWith(block, group.at(-1)!)) group.push(block);
    else groups.push([block]);
    return groups;
  }, []);
/** Lists stay together, and with the title above them. */
const isListed = ({ kind }: Block, before: Block) => kind === "item" && before.kind !== "text" && before.kind !== "code";

export function Prose({ children, ...look }: Look & { children: string }) {
  const blocks = blocksOf(children);
  const draw = ({ kind, text }: Block) => {
    if (kind === "code") return <Plain label="Code">{text}</Plain>;
    if (kind === "title") return <Text size="lg" role="heading" weight="medium">{text}</Text>;
    if (kind !== "item") return <Words bold={kind === "heading"} {...look}>{text}</Words>;
    return (
      <Stack direction="row" gap={10} padding={{ x: "sm", y: "none" }}>
        <Text size={look.size}>•</Text>
        <Stack width="fill"><Words {...look}>{text}</Words></Stack>
      </Stack>
    );
  };
  return (
    <Stack gap={30}>
      {grouped(blocks, ({ kind }) => kind !== "title").map((part, index) => (
        <Stack key={index} gap="md">
          {grouped(part, isListed).map((some, index) => <Stack key={index} gap="sm">{some.map((block, index) => <Stack key={index}>{draw(block)}</Stack>)}</Stack>)}
        </Stack>
      ))}
    </Stack>
  );
}

/** Output, code, or a conversation, exactly as it was. */
export function Plain({ label, children }: { key?: string | number; label: string; children: string }) {
  return (
    <Surface label={label} color="surfaceLow" padding="sm" radius="md">
      <Text size="xs" mono>{children}</Text>
    </Surface>
  );
}
