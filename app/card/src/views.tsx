// How each block of a card looks.
import { Canvas, Divider, Press, Stack, Surface, Text } from "doomed";
import { bandsOf } from "../../src/components/bands";
import { FileRow } from "../../src/components/bits";
import { EditCard, editAt } from "../../src/components/edit";
import { Bands } from "../../src/components/file";
import { Mark, Tag } from "../../src/components/marks";
import { filesOf } from "../../src/components/patch";
import { Plain, Prose } from "../../src/components/prose";
import { count, line } from "../../src/components/words";
import type { Act, Block, Row } from "./blocks";

type Said = Record<string, "sending" | "sent" | "copied" | "lost">;
interface Doing {
  open: readonly string[];
  code: Record<string, string>;
  said: Said;
  onAct: (act: Act) => void;
  onToggle: (key: string) => void;
  onFile: (change: string, path: string) => void;
}
type Of<K extends Block["kind"]> = Extract<Block, { kind: K }>;

const SAID = { sending: "Sending…", sent: "In the chat", copied: "Copied. Paste it into the chat.", lost: "It didn't get to the chat. Write it there yourself." };
const wasSaid = (said: Said, what: string) => said[what] === "sending" || said[what] === "sent";

function Acts({ items, said, onAct }: { items: readonly Act[]; said: Said; onAct: Doing["onAct"] }) {
  const last = items.find(({ what }) => said[what]);
  return (
    <Stack direction="row" gap="sm" align="center">
      {items.map((act) => (
        <Press key={act.what} label={act.label} variant={act.main ? "default" : "outline"} color={act.main ? "accent" : undefined} compact disabled={wasSaid(said, act.what)} onPress={() => onAct(act)} />
      ))}
      {last && <Text size="xs" color="muted">{SAID[said[last.what]!]}</Text>}
    </Stack>
  );
}

const Title = ({ children }: { children: string }) => <Text size="xs" color="muted" weight="medium">{children}</Text>;

function RowView({ id, row: { title, detail, look, log, acts }, open, said, onAct, onToggle }: Doing & { key?: string | number; id: string; row: Row }) {
  const isOpen = open.includes(id);
  return (
    <Stack gap="xs" label={title}>
      <Stack
        direction="row"
        gap="sm"
        align="center"
        end={
          <Stack direction="row" gap="sm" align="center">
            {log && <Press id={`log-${id}`} label={isOpen ? "Hide log" : "Log"} variant="ghost" compact onPress={() => onToggle(id)} />}
            {acts.length > 0 && <Acts items={acts} said={said} onAct={onAct} />}
          </Stack>
        }
      >
        <Stack direction="row" gap="sm" width="fill" align="start">
          <Mark look={look} />
          <Stack gap="none" width="fill">
            <Text size="sm" truncate>{title}</Text>
            <Text size="xs" color="muted" truncate>{line(look.label, detail)}</Text>
          </Stack>
        </Stack>
      </Stack>
      {log && isOpen && <Plain label={`Log of ${title}`}>{log}</Plain>}
    </Stack>
  );
}

function Rows({ id, block: { title, items, more }, ...doing }: Doing & { id: string; block: Of<"rows"> }) {
  return (
    <Stack gap="sm" label={title || undefined}>
      {title && <Title>{title}</Title>}
      {items.map((row, index) => <RowView key={index} id={`${id}-${index}`} row={row} {...doing} />)}
      {more > 0 && <Text size="xs" color="muted">{`${more} more in Vein`}</Text>}
    </Stack>
  );
}

const none = () => {};

/** The same code as on Vein's review page. Lines that were removed or edited show what they were when someone presses them. */
function Code({ diff, open, onToggle }: { diff: string; open: readonly string[]; onToggle: Doing["onToggle"] }) {
  const files = filesOf(diff);
  const file = files[0];
  if (!file || file.hunks.length === 0) return <Text size="xs" color="muted">There are no lines to show. Open it in Vein.</Text>;
  const edit = open.map((id) => editAt(files, id)).find(Boolean);
  const bands = bandsOf(file, { threads: [], opened: Object.fromEntries(open.map((id) => [id, true])), onlyThreads: false, target: 0, split: false });
  return (
    <Surface label={`Code of ${file.path}`} color="surfaceLow" padding="none" radius="md">
      <Bands
        lineId=""
        file={file}
        files={files}
        bands={bands}
        target={0}
        top={0}
        look={{ now: 0, split: false, wrap: false, names: false, counts: false, menu: open.find((id) => id.startsWith(`edit:${file.path}:`)) ?? "" }}
        isOpen={(id) => open.includes(id)}
        drafts={{}}
        near={() => true}
        hands={{ toggle: onToggle, menu: onToggle, goTo: none, read: none, draft: none, closeDraft: none, send: none }}
      />
      {edit && <Stack gap="none" label="Before the edit"><Divider /><EditCard {...edit} /></Stack>}
    </Surface>
  );
}

function Files({ block: { change, items, more }, open, code, onFile, onToggle }: Doing & { block: Of<"files"> }) {
  return (
    <Stack gap="xs" label="Files">
      <Title>{count(items.length + more, "file")}</Title>
      {items.map((file) => {
        const key = `${change}:${file.path}`;
        const isOpen = open.includes(key);
        const diff = code[key];
        return (
          <Stack key={key} gap="xs">
            <FileRow file={{ ...file, widest: 0, hunks: [] }} on={isOpen} onPress={() => onFile(change, file.path)} />
            {isOpen && (diff ? <Code diff={diff} open={open} onToggle={onToggle} /> : <Text size="xs" color="muted">{diff === "" ? "Its code didn't load. Open it in Vein." : "Loading…"}</Text>)}
          </Stack>
        );
      })}
      {more > 0 && <Text size="xs" color="muted">{`${more} more in Vein`}</Text>}
    </Stack>
  );
}

function Question({ block: { question, context, options, recommended, answer }, said, onAct }: Doing & { block: Of<"question"> }) {
  const picked = options.find(({ act }) => act && said[act.what]);
  return (
    <Stack gap="sm" label={question}>
      <Text role="heading" weight="medium">{question}</Text>
      {context && <Prose size="sm" color="muted">{context}</Prose>}
      {answer ? (
        <Surface color="surfaceHigh" border="none" padding="sm" radius="md" label="The answer"><Text size="sm" weight="medium">{answer}</Text></Surface>
      ) : (
        options.map(({ label, consequence, act }, index) => {
          const inside = (
            <Stack direction="row" gap="sm" align="center">
              <Stack gap="none" width="fill">
                <Text size="sm" weight="medium">{label}</Text>
                {consequence && <Text size="sm" color="muted">{consequence}</Text>}
              </Stack>
              {index === recommended && <Tag label="Recommended" tone="muted" />}
            </Stack>
          );
          // Without something to do, it only says what someone can pick in Vein.
          return act ? (
            <Press key={index} label={label} variant="outline" radius="md" width="fill" disabled={picked?.act !== undefined && wasSaid(said, picked.act.what)} onPress={() => onAct(act)}>{inside}</Press>
          ) : (
            <Stack key={index} label={label}>{inside}</Stack>
          );
        })
      )}
      {picked?.act && !answer && <Text size="xs" color="muted">{SAID[said[picked.act.what]!]}</Text>}
    </Stack>
  );
}

function Facts({ block: { items } }: { block: Of<"facts"> }) {
  return (
    <Stack direction="row" gap="lg" label="Facts">
      {items.map(({ label, value, tone }, index) => (
        <Stack key={index} gap="none">
          <Text size="xs" color="muted">{label}</Text>
          <Text size="md" weight="medium" color={tone}>{value}</Text>
        </Stack>
      ))}
    </Stack>
  );
}

function Table({ block: { columns, rows } }: { block: Of<"table"> }) {
  const row = (cells: readonly string[], isHead: boolean) => (
    <Stack direction="row" gap="md">
      {cells.map((cell, index) => <Stack key={index} width="fill"><Text size={isHead ? "xs" : "sm"} color={isHead ? "muted" : undefined}>{cell || " "}</Text></Stack>)}
    </Stack>
  );
  return (
    <Stack gap="sm" label="Table">
      {row(columns, true)}
      {rows.map((cells, index) => <Stack key={index} gap="sm"><Divider />{row(cells, false)}</Stack>)}
    </Stack>
  );
}

const BAR = 180;
function Bars({ block: { title, items } }: { block: Of<"bars"> }) {
  const most = Math.max(...items.map(({ value }) => value), 0) || 1;
  return (
    <Stack gap="sm" label={title}>
      <Title>{title}</Title>
      {items.map(({ label, value, says }, index) => (
        <Stack key={index} direction="row" gap="md" align="center" start={<Text size="sm" truncate>{label}</Text>} end={<Stack direction="row" gap="md" align="center">
          <Text size="sm" color="muted" truncate>{says}</Text>
          <Canvas
            plain
            label={`${label}: ${says}`}
            width={BAR}
            height={8}
            shapes={[
              { box: true, x: 0, y: 0, width: BAR, height: 8, radius: 4, color: "control" },
              ...(value > 0 ? [{ box: true as const, x: 0, y: 0, width: Math.max(8, (BAR * value) / most), height: 8, radius: 4, color: "accent" as const }] : []),
            ]}
          />
        </Stack>} />
      ))}
    </Stack>
  );
}

export function BlockView({ id, block, ...doing }: Doing & { key?: string | number; id: string; block: Block }) {
  switch (block.kind) {
    case "text": return <Prose size="sm">{block.text}</Prose>;
    case "facts": return <Facts block={block} />;
    case "table": return <Table block={block} />;
    case "bars": return <Bars block={block} />;
    case "rows": return <Rows id={id} block={block} {...doing} />;
    case "files": return <Files block={block} {...doing} />;
    case "question": return <Question block={block} {...doing} />;
    case "acts": return <Acts items={block.items} said={doing.said} onAct={doing.onAct} />;
  }
}
