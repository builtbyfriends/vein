// One changed file: its name, its code, and what people and agents said between the lines.
import { Divider, Icon, Input, Press, Stack, Surface, Text, type Drawing } from "doomed";
import { CUT, heightOf, TOP, type Band, type Thread } from "./bands";
import { Check, Count, Face, FileName, Priority, Rest, Room, Tool } from "./bits";
import { Code, type Style } from "./code";
import { removedLabel } from "./edits";
import type { FilePatch, Line, Place } from "./patch";
import { Prose, Words } from "./prose";
import { ago } from "./words";

/** What a card can do. The pages give all cards the same one. */
export interface Hands {
  toggle: (id: string, open: boolean) => void;
  goTo: (place: Place, from?: Place) => void;
  read: (path: string, on: boolean) => void;
  draft: (id: string, text: string) => void;
  closeDraft: (id: string) => void;
  /** Sends the draft with this id. */
  send: (draft: string, path: string, line: number, findingId: string) => void;
  menu: (id: string) => void;
}
export interface Look {
  now: number;
  split: boolean;
  wrap: boolean;
  names: boolean;
  counts: boolean;
  /** The menu that is open. */
  menu: string;
}
export interface CardProps {
  key?: string;
  id: string;
  lineId: string;
  file: FilePatch;
  files: FilePatch[];
  bands: readonly Band[];
  /** What the tests in this file check, if that shows in place of the code. */
  tests?: readonly { name: string; line: number; isGroup: boolean }[];
  folded: boolean;
  isRead: boolean;
  target: number;
  back?: Place;
  look: Look;
  isOpen: (id: string) => boolean;
  drafts: Readonly<Record<string, string>>;
  /** How far down the page this card starts, as far as anyone can tell. */
  top: number;
  near: (from: number, to: number) => boolean;
  hands: Hands;
}

/** Behind the name of a file. It is square at the bottom, where the code starts. */
const header = (folded: boolean) => ({ width, height }: { width: number; height: number }): Drawing[] => {
  const round: Drawing = { box: true, x: 0, y: 0, width, height, radius: 9, color: "surfaceHigh" };
  const square: Drawing = { box: true, x: 0, y: height / 2, width, height: height / 2, color: "surfaceHigh" };
  return folded ? [round] : [round, square];
};

/** Behind lines that don't show. */
const hidden = ({ width, height }: { width: number; height: number }): Drawing[] => [{ box: true, x: 0, y: 0, width, height, color: "surface" }];
/** Where lines were removed. */
const hairline = ({ width, height }: { width: number; height: number }): Drawing[] => [{ box: true, x: 0, y: Math.floor(height / 2), width, height: 1, color: "danger", alpha: 0.35 }];

export function FileCard(props: CardProps) {
  const { id, file, folded, isRead, look, hands, tests } = props;
  return (
    <Surface label={file.path} color="surfaceLow" padding="none" radius="md">
      <Stack gap="none">
        <Stack direction="row" gap="none" align="center" backdrop={header(folded)}>
          <Room width={8} height={TOP - 1} />
          <Stack width="fill">
            <Stack>
              <Press id={id} label={`${folded ? "Open" : "Fold"} ${file.path}`} variant="ghost" compact a11y={{ role: "button", expanded: !folded }} onPress={() => hands.toggle(id, folded)}>
                <FileName file={file} />
              </Press>
            </Stack>
          </Stack>
          {folded && file.isGone && <Text size="sm" color="muted" truncate>Show deleted file</Text>}
          {folded && file.isGone && <Room width={12} />}
          {look.counts && <Count added={file.added} removed={file.removed} />}
          <Room width={8} />
          <Check label="Reviewed" name={`Reviewed ${file.path}`} on={isRead} onPress={() => hands.read(file.path, !isRead)} />
          <Tool id={`more:${file.path}`} label={`Actions for ${file.path}`} icon="more" onPress={() => hands.menu(`file:${file.path}`)} />
          <Room width={6} />
        </Stack>
        {!folded && <Divider />}
        {!folded && (tests ? <Tests {...props} tests={tests} /> : <Bands {...props} />)}
        {!folded && <Room height={6} />}
      </Stack>
    </Surface>
  );
}

/** The code of a file, without its name. */
export function Bands(props: Omit<CardProps, "folded" | "isRead" | "id">) {
  const { file, files, bands, look, isOpen, hands, target, back, near } = props;
  let y = props.top + TOP;
  return (
    <Stack gap="none">
      {bands.map((band, index) => {
        const top = y;
        y += heightOf(band, look, isOpen);
        const code = (lines: readonly Line[], style: Style, top: number) => (
            <Code
              key={index}
              file={file}
              files={files}
              lines={lines}
              style={style}
              open={look.menu}
              wrap={look.wrap}
              names={look.names}
              target={target}
              near={(from, to) => near(top + from, top + to)}
              onName={(place, from) => hands.goTo(place, { path: file.path, line: from })}
              onLine={(line) => hands.draft(`${file.path}:${line}`, "")}
              onEdit={hands.menu}
            />
        );
        if (band.kind === "code") return code(band.lines, look.split ? "split" : "blended", top);
        if (band.kind === "cut") {
          const open = isOpen(band.id);
          const says = removedLabel(band.lines);
          return (
            <Stack key={band.id} gap="none">
              <Press label={`${open ? "Hide" : "Show"}: ${says}`} variant="ghost" flush width="fill" a11y={{ role: "button", expanded: open }} onPress={() => hands.toggle(band.id, !open)}>
                <Stack direction="row" gap="none" align="center" backdrop={hairline}>
                  <Room width={1} height={CUT} />
                  <Rest />
                  <Surface color="surfaceLow" border="none" radius="none" padding="none">
                    <Stack direction="row" gap="none"><Room width={10} /><Text size="xs" color="danger" truncate>{says}</Text><Room width={10} /></Stack>
                  </Surface>
                  <Room width={12} />
                </Stack>
              </Press>
              {open && code(band.lines, "regular", top + CUT)}
            </Stack>
          );
        }
        if (band.kind === "thread") return <ThreadCard key={band.thread.id} thread={band.thread} props={props} />;
        if (band.kind === "back") {
          return (
            <Stack key="back">
              <Press id={props.lineId} label={back?.path ? `Back to ${back.path}, line ${back.line}` : `Line ${target}`} variant="ghost" compact width="fill" onPress={() => (back?.path ? hands.goTo(back) : hands.goTo({ path: file.path, line: 0 }))}>
                <Stack direction="row" gap="sm" align="center">
                  <Room width={42} />
                  <Icon name={back?.path ? "back" : "down"} size={12} color="info" />
                  <Text size="xs" color="info" truncate>{back?.path ? `Back to ${back.path}, line ${back.line}` : `Line ${target}`}</Text>
                </Stack>
              </Press>
            </Stack>
          );
        }
        const says = `${band.count.toLocaleString("en")} ${band.what} ${band.count === 1 ? "line" : "lines"}`;
        return (
          <Stack key={band.id || `gap${index}`} gap="none" backdrop={hidden}>
            <Press label={says} variant="ghost" compact width="fill" disabled={!band.id} onPress={() => hands.toggle(band.id, true)}>
              <Stack direction="row" gap="none" align="center">
                <Room width={12} height={18} />
                {band.id && <Icon name={index === 0 ? "up" : "down"} size={12} color="muted" />}
                <Room width={36} />
                <Text size="sm" color="muted" truncate>{says}</Text>
              </Stack>
            </Press>
          </Stack>
        );
      })}
    </Stack>
  );
}

function ThreadCard({ thread, props }: { key?: string; thread: Thread; props: Omit<CardProps, "folded" | "isRead" | "id"> }) {
  const { finding, said } = thread;
  const { file, isOpen, hands, drafts, look } = props;
  const open = isOpen(thread.id);
  const isNew = !finding && said.length === 0;
  const lines = finding && finding.start < finding.line ? `Lines ${finding.start}–${finding.line}` : `Line ${thread.line}`;
  const name = finding?.title ?? said[0]?.text ?? "New comment";
  return (
    <Surface color="surfaceLow" border="none" radius="none" padding="sm">
      <Surface label={name} color="surfaceHigh" border="strong" radius="sm" padding="none">
        <Stack gap="none">
          <Press id={`thread-${thread.id}`} label={open ? `Collapse ${name}` : name} variant="ghost" compact width="fill" onPress={() => (isNew ? hands.closeDraft(thread.id) : hands.toggle(thread.id, !open))}>
            <Stack direction="row" gap="sm" align="center" end={finding?.resolved ? <Stack direction="row" gap="xs" align="center"><Icon name="statusDone" color="muted" /><Text size="sm" color="muted" truncate>Resolved</Text></Stack> : <Icon name={open ? "chevronDown" : "chevronRight"} color="muted" />}>
              <Room height={26} />
              <Text size="sm" color="muted" truncate>{isNew ? "Cancel" : open ? "Collapse" : name}</Text>
            </Stack>
          </Press>
          {open && <Divider />}
          {open && (
            <Surface color="surfaceHigh" border="none" radius="sm" padding="md">
              <Stack gap="md">
                {finding && (
                  <Stack gap="sm">
                    <Byline name={finding.by} person={false} says={`${ago(look.now, finding.at)} · ${lines}`} />
                    <Stack direction="row" gap="sm" align="center"><Priority level={finding.priority} /><Stack width="fill"><Text weight="medium">{finding.title}</Text></Stack></Stack>
                    <Prose onFile={(path) => hands.goTo({ path, line: 0 })}>{finding.body}</Prose>
                  </Stack>
                )}
                {said.map((one) => (
                  <Stack key={one.id} gap="xs">
                    <Byline name={one.by} person={one.person} says={finding ? ago(look.now, one.at) : `${ago(look.now, one.at)} · ${lines}`} />
                    <Words>{one.text}</Words>
                  </Stack>
                ))}
                <Divider />
                <Reply label={isNew ? `Comment on line ${thread.line}` : `Reply to ${name}`} placeholder={isNew ? "Leave a comment…" : "Leave a reply…"} value={drafts[thread.id] ?? ""} onChange={(text) => hands.draft(thread.id, text)} onSend={() => hands.send(thread.id, file.path, thread.line, finding ? thread.id : "")} />
              </Stack>
            </Surface>
          )}
        </Stack>
      </Surface>
    </Surface>
  );
}

const Byline = ({ name, person, says }: { name: string; person: boolean; says: string }) => (
  <Stack direction="row" gap="sm" align="center">
    <Face name={name} person={person} />
    <Text size="sm" weight="medium" truncate>{name}</Text>
    <Text size="sm" color="muted" truncate>{says}</Text>
  </Stack>
);

export function Reply({ label, placeholder, value, onChange, onSend }: { label: string; placeholder: string; value: string; onChange: (text: string) => void; onSend: () => void }) {
  return (
    <Stack direction="row" gap="sm" align="center">
      <Input label={label} placeholder={placeholder} variant="plain" width="fill" value={value} onChange={onChange} onSubmit={onSend} />
      <Stack><Press label="Send" color="accent" compact radius="full" disabled={!value.trim()} onPress={onSend}><Icon name="up" /></Press></Stack>
    </Stack>
  );
}

const TEST = /^\s*(describe|test|it)\(\s*(["'`])(.*?)\2/;
export function testsIn(file: FilePatch): { name: string; line: number; isGroup: boolean }[] {
  return file.hunks.flatMap(({ lines }) =>
    lines.flatMap(({ now, text }) => {
      const found = now > 0 ? TEST.exec(text) : null;
      return found ? [{ name: found[3]!, line: now, isGroup: found[1] === "describe" }] : [];
    }),
  );
}

function Tests({ file, tests, hands }: CardProps & { tests: NonNullable<CardProps["tests"]> }) {
  return (
    <Surface color="surfaceLow" border="none" radius="none" padding="xs">
      <Stack gap="none" label={`Tests in ${file.path}`}>
        {tests.map(({ name, line, isGroup }) => (
          <Press key={line} label={name} variant="ghost" compact width="fill" onPress={() => hands.goTo({ path: file.path, line })}>
            <Stack direction="row" gap="sm" align="center" end={<Text size="xs" mono color="muted">{String(line)}</Text>}>
              {!isGroup && <Icon name="statusDone" color="success" />}
              <Text size="sm" weight={isGroup ? "medium" : undefined} truncate>{name}</Text>
            </Stack>
          </Press>
        ))}
      </Stack>
    </Surface>
  );
}
