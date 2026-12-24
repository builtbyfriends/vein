// Draws lines of code. Each color is one text with spaces where the others are, so they line up in any monospaced font.
import { Canvas, Scroll, Stack, Surface, type CanvasColor, type Drawing } from "doomed";
import { pairs, ROW, rowsOf, WRAP_AT } from "./bands";
import { colorsOf, type Token } from "./highlight";
import { blended, type Edit } from "./edits";
import { definitionOf, placeIn, type FilePatch, type Line, type Place } from "./patch";
import { Room } from "./bits";

// These are names in the `lines` and `code` palettes of `tokens.ts`.
const BEHIND = { add: "surfaceHigh", drop: "control", same: "surfaceLow" } as const;
const AIMED = "background";
const NONE = "surface";
const NUMBER = { add: "success", edit: "info", drop: "danger", same: "borderStrong" } as const;
const SIGN = { add: "+", edit: "~", drop: "−", same: "" } as const;
/** In the gutter: where numbers end, the bar of a line that isn't the same, and the middle of its sign. */
const [NUMBERS, BAR, SIGNS] = [38, 46, 58];
const GUTTER = 72;
/** Behind words, on light and dark. */
const [NEW, GONE] = [0x2fbf55, 0xf0524f];
/** Of one character. Fonts differ by a few percent, so a press goes to the nearest name. */
const CHARACTER = 7.22;
/** At least as wide as a big window, because a drawing can't stretch. */
const widthOf = ({ widest }: FilePatch) => Math.min(8000, Math.max(2000, Math.ceil(widest * 7.4)));
/** Rows in one drawing. */
const PIECE = 40;

/** `blended` shows the lines as they are now, `split` both sides, and `regular` puts a color behind whole lines. */
export type Style = "blended" | "split" | "regular";
interface Props {
  file: FilePatch;
  files: FilePatch[];
  lines: readonly Line[];
  style: Style;
  /** The edit whose old line shows. */
  open: string;
  wrap: boolean;
  names: boolean;
  target: number;
  /** Whether these pixels, from the top of this block, are near what shows. */
  near: (from: number, to: number) => boolean;
  onName: (place: Place, from: number) => void;
  onLine: (line: number) => void;
  onEdit: (id: string) => void;
}
interface RowOf {
  line?: Line;
  /** The part of the line in this row. */
  from: number;
  to: number;
}

export const editId = ({ path }: FilePatch, line: number | string) => `edit:${path}:${line}`;
export const widthOfText = (characters: number) => GUTTER + Math.ceil(characters * CHARACTER) + 16;
const colorOf = (line: Line | undefined, { target, style }: Props): CanvasColor => (!line ? NONE : target > 0 && line.now === target ? AIMED : style === "regular" ? BEHIND[line.kind] : BEHIND.same);
/** Whether this line shows what it was edited from. */
const editOf = (line: Line | undefined, { file, style }: Props): Edit | undefined => (line && style === "blended" && line.kind === "add" ? blended(file).edits.get(line) : undefined);
const kindOf = (line: Line, props: Props) => (editOf(line, props) ? "edit" : line.kind);

function rowsFrom(lines: readonly (Line | undefined)[], heights: readonly number[], columns: number): RowOf[] {
  return lines.flatMap((line, index) => Array.from({ length: heights[index]! }, (_, row) => ({ line, from: columns ? row * columns : 0, to: columns ? (row + 1) * columns : Infinity })));
}

function cut(tokens: readonly Token[], { from, to }: RowOf): Token[] {
  if (from === 0 && to === Infinity) return [...tokens];
  return tokens.flatMap(([at, text, color]) => {
    const start = Math.max(at, from);
    const end = Math.min(at + text.length, to);
    return end > start ? [[start - from, text.slice(start - at, end - at), color] as const] : [];
  });
}

const isName = (text: string) => text.length > 1 && /^[A-Za-z_$][\w$]*$/.test(text);

/** Boxes behind words, and bars where words are gone. */
function wordShapes({ line, from, to }: RowOf, y: number, props: Props): Drawing[] {
  const edit = line && blended(props.file).edits.get(line);
  if (!edit) return [];
  const isOld = line === edit.old;
  const behind = (isOld ? edit.removed : edit.added)
    .filter(([start, end]) => end > from && start < to)
    .map(([start, end]): Drawing => ({ box: true, x: (Math.max(start, from) - from) * CHARACTER - 1, y: y + 1, width: (Math.min(end, to) - Math.max(start, from)) * CHARACTER + 2, height: ROW - 2, radius: 4, color: isOld ? GONE : NEW, alpha: 0.28 }));
  const bars = props.style === "blended" ? edit.gone.filter((at) => at >= from && at < to) : [];
  return [...behind, ...bars.map((at): Drawing => ({ box: true, x: Math.max(0, (at - from) * CHARACTER - 1), y: y + 1, width: 2, height: ROW - 2, color: GONE }))];
}

function codeShapes(rows: readonly RowOf[], props: Props): Drawing[] {
  const { file, files, names } = props;
  const colors = colorsOf(file);
  const shapes: Drawing[] = [];
  rows.forEach((row, index) => {
    const y = index * ROW;
    shapes.push({ box: true, x: 0, y, width: widthOf(file), height: ROW, color: colorOf(row.line, props) });
    if (!row.line) return;
    shapes.push(...wordShapes(row, y, props));
    const layers = new Map<Token[2], string>();
    let under = "";
    for (const [at, text, color] of cut(colors.get(row.line) ?? [], row)) {
      if (!text.trim()) continue;
      const before = layers.get(color) ?? "";
      layers.set(color, before + " ".repeat(at - before.length) + text);
      if (names && isName(text) && definitionOf(files, text, file.path)) under += " ".repeat(at - under.length) + "_".repeat(text.length);
    }
    for (const [color, text] of layers) shapes.push({ x: 0, y: y + 4, text, size: "xs", mono: true, color });
    if (under) shapes.push({ x: 0, y: y + 6, text: under, size: "xs", mono: true, color: "text", alpha: 0.4 });
  });
  return shapes;
}

function gutterShapes(rows: readonly RowOf[], side: "old" | "now" | "both", props: Props): Drawing[] {
  return rows.flatMap(({ line, from }, index): Drawing[] => {
    const y = index * ROW;
    const shapes: Drawing[] = [{ box: true, x: 0, y, width: GUTTER, height: ROW, color: colorOf(line, props) }];
    if (!line) return shapes;
    const kind = kindOf(line, props);
    const color = NUMBER[kind];
    if (kind === "edit") for (let dash = 0; dash < ROW; dash += 4) shapes.push({ box: true, x: BAR, y: y + dash, width: 2, height: 2, color });
    else if (kind !== "same") shapes.push({ box: true, x: BAR, y, width: 2, height: ROW, color });
    if (from === 0 && SIGN[kind]) shapes.push({ x: SIGNS, y: y + 4, text: SIGN[kind], size: "xs", mono: true, align: "center", color });
    const number = side === "old" ? line.old : side === "now" ? line.now : line.now || line.old;
    if (from === 0 && number) shapes.push({ x: NUMBERS, y: y + 4, text: String(number), size: "xs", mono: true, align: "end", color });
    return shapes;
  });
}

/** What agents and screen readers get: a regular diff, with the old line above the one that it became. */
function labelOf({ line, from }: RowOf, props: Props): string {
  if (!line || from > 0) return "";
  const edit = editOf(line, props);
  if (edit) return `- ${edit.old.text}\n+ ${line.text}`;
  return `${line.kind === "add" ? "+" : line.kind === "drop" ? "-" : " "} ${line.text}`;
}

/** The name nearest to a press, if one is close. */
function nameAt(props: Props, row: RowOf | undefined, x: number): Place | undefined {
  if (!row?.line || !props.names) return undefined;
  const column = x / CHARACTER;
  let best: { far: number; place: Place } | undefined;
  for (const [at, text] of cut(colorsOf(props.file).get(row.line) ?? [], row)) {
    if (!isName(text)) continue;
    const far = column < at ? at - column : Math.max(0, column - at - text.length);
    if (far > 1.5 || (best && best.far <= far)) continue;
    const place = definitionOf(props.files, text, props.file.path);
    if (place) best = { far, place };
  }
  return best?.place;
}

function Side({ rows, side, props }: { key?: string; rows: readonly RowOf[]; side: "old" | "now" | "both"; props: Props }) {
  const pieces: { rows: RowOf[]; at: number; shows: boolean }[] = [];
  const isOpen = (row: RowOf | undefined) => row?.from === 0 && !!props.open && editOf(row.line, props) !== undefined && editId(props.file, row.line!.now) === props.open;
  // The old line shows over the start of a piece.
  const opened = rows.findIndex(isOpen);
  for (let at = 0; at < rows.length; ) {
    const end = at < opened ? Math.min(at + PIECE, opened) : at + PIECE;
    pieces.push({ rows: rows.slice(at, end), at, shows: props.near(at * ROW, end * ROW) });
    at = end;
  }
  /** Pieces far away are only as tall as they would be. */
  const each = (draw: (piece: RowOf[], at: number) => unknown) => pieces.map(({ rows: some, at, shows }) => (shows ? draw(some, at) : <Room key={`far${at}`} height={some.length * ROW} />)) as any;
  const press = (some: RowOf[], act: (row: RowOf | undefined, x: number) => void) => (event: { dx: number; dy: number; ratioX: number; ratioY: number; width: number; height: number; cancelled: boolean }) => {
    if (event.cancelled || Math.hypot(event.dx, event.dy) > 4) return;
    act(some[Math.floor((event.ratioY * event.height) / ROW)], event.ratioX * event.width);
  };
  return (
    <Stack direction="row" gap="none" width="fill">
      <Surface palette="lines" color="surfaceLow" border="none" radius="none" padding="none">
        <Stack gap="none" label={`${props.file.path} line numbers`}>
          {each((some, at) => (
            <Stack key={`numbers${at}`} gap="none" cursor="pointer" dragSlop={0} onDragEnd={press(some, (row, x) => {
              if (!row?.line?.now) return;
              if (x > BAR && editOf(row.line, props)) props.onEdit(editId(props.file, row.line.now));
              else props.onLine(row.line.now);
            })}>
              <Canvas plain label={`${side} numbers ${at}`} width={GUTTER} height={some.length * ROW} shapes={gutterShapes(some, side, props)} />
            </Stack>
          ))}
        </Stack>
      </Surface>
      <Surface palette="code" color="surfaceLow" border="none" radius="none" padding="none" width="fill">
        <Scroll label={`${props.file.path} code`} width="fill" gap="none">
          <Stack gap="none">
            {each((some, at) => (
              <Stack
                key={`code${at}`}
                id={at === opened ? props.open : undefined}
                direction="row"
                gap="none"
                end={
                  <Stack gap="none" dragSlop={0} onDragEnd={press(some, (row, x) => {
                    const edit = editOf(row?.line, props);
                    if (edit?.gone.some((column) => Math.abs((column - row!.from) * CHARACTER - x) < 6)) return props.onEdit(editId(props.file, edit.now.now));
                    const place = nameAt(props, row, x);
                    if (place) props.onName(place, placeIn(props.lines, row!.line!));
                  })}>
                    <Canvas plain label={some.map((row) => labelOf(row, props)).join("\n")} width={widthOf(props.file)} height={some.length * ROW} shapes={codeShapes(some, props)} />
                  </Stack>
                }
              />
            ))}
          </Stack>
        </Scroll>
      </Surface>
    </Stack>
  );
}

export function Code(props: Props) {
  const { lines, style, wrap } = props;
  if (style !== "split") {
    const columns = wrap ? WRAP_AT : 0;
    return <Side rows={rowsFrom(lines, lines.map((line) => rowsOf(line, columns)), columns)} side="both" props={props} />;
  }
  const columns = wrap ? WRAP_AT / 2 : 0;
  const both = pairs(lines);
  const heights = both.map(([old, now]) => Math.max(rowsOf(old, columns), rowsOf(now, columns)));
  return (
    <Stack direction="row" gap="none">
      <Side rows={rowsFrom(both.map(([old]) => old), heights, columns)} side="old" props={props} />
      <Side rows={rowsFrom(both.map(([, now]) => now), heights, columns)} side="now" props={props} />
    </Stack>
  );
}
