// Draws lines of code. Each color is one text with spaces where the others are, so they line up in any monospaced font.
import { Canvas, Scroll, Stack, Surface, type CanvasColor, type Drawing } from "doomed";
import { pairs, ROW, rowsOf, WRAP_AT } from "./bands";
import { colorsOf, type Token } from "./highlight";
import { definitionOf, placeIn, type FilePatch, type Line, type Place } from "./patch";
import { Room } from "./bits";

// These are names in the `lines` and `code` palettes of `tokens.ts`.
const BEHIND = { add: "surfaceHigh", drop: "control", same: "surfaceLow" } as const;
const AIMED = "background";
const NONE = "surface";
const NUMBER = { add: "success", drop: "danger", same: "borderStrong" } as const;
const GUTTER = 60;
/** Of one character. Fonts differ by a few percent, so a press goes to the nearest name. */
const CHARACTER = 7.22;
/** At least as wide as a big window, because a drawing can't stretch. */
const widthOf = ({ widest }: FilePatch) => Math.min(8000, Math.max(2000, Math.ceil(widest * 7.4)));
/** Rows in one drawing. */
const PIECE = 40;

interface Props {
  file: FilePatch;
  files: FilePatch[];
  lines: readonly Line[];
  split: boolean;
  wrap: boolean;
  names: boolean;
  target: number;
  /** Whether these pixels, from the top of this block, are near what shows. */
  near: (from: number, to: number) => boolean;
  onName: (place: Place, from: number) => void;
  onLine: (line: number) => void;
}
interface RowOf {
  line?: Line;
  /** The part of the line in this row. */
  from: number;
  to: number;
}

const colorOf = (line: Line | undefined, target: number): CanvasColor => (!line ? NONE : target > 0 && line.now === target ? AIMED : BEHIND[line.kind]);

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

function codeShapes(rows: readonly RowOf[], { file, files, names, target }: Props): Drawing[] {
  const colors = colorsOf(file);
  const shapes: Drawing[] = [];
  rows.forEach((row, index) => {
    const y = index * ROW;
    shapes.push({ box: true, x: 0, y, width: widthOf(file), height: ROW, color: colorOf(row.line, target) });
    if (!row.line) return;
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

function gutterShapes(rows: readonly RowOf[], side: "old" | "now" | "both", target: number): Drawing[] {
  return rows.flatMap(({ line, from }, index): Drawing[] => {
    const y = index * ROW;
    const shapes: Drawing[] = [{ box: true, x: 0, y, width: GUTTER, height: ROW, color: colorOf(line, target) }];
    if (!line) return shapes;
    if (line.kind !== "same") shapes.push({ box: true, x: 0, y, width: 1, height: ROW, color: NUMBER[line.kind] });
    const number = side === "old" ? line.old : side === "now" ? line.now : line.now || line.old;
    if (from === 0 && number) shapes.push({ x: 40, y: y + 4, text: String(number), size: "xs", mono: true, align: "end", color: NUMBER[line.kind] });
    return shapes;
  });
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
  for (let at = 0; at < rows.length; at += PIECE) pieces.push({ rows: rows.slice(at, at + PIECE), at, shows: props.near(at * ROW, (at + PIECE) * ROW) });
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
            <Stack key={`numbers${at}`} gap="none" cursor="pointer" dragSlop={0} onDragEnd={press(some, (row) => row?.line?.now && props.onLine(row.line.now))}>
              <Canvas plain label={`${side} numbers ${at}`} width={GUTTER} height={some.length * ROW} shapes={gutterShapes(some, side, props.target)} />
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
                direction="row"
                gap="none"
                end={
                  <Stack gap="none" dragSlop={0} onDragEnd={press(some, (row, x) => {
                    const place = nameAt(props, row, x);
                    if (place) props.onName(place, placeIn(props.lines, row!.line!));
                  })}>
                    <Canvas plain label={some.map(({ line }) => line?.text ?? "").join("\n")} width={widthOf(props.file)} height={some.length * ROW} shapes={codeShapes(some, props)} />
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
  const { lines, split, wrap } = props;
  if (!split) {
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
