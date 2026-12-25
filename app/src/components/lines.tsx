// Draws the lines of the timeline. Each row has its own piece of them, and the pieces meet at the edges.
import { Canvas, iconDrawing, type CanvasColor, type Drawing } from "doomed";
import type { Lane, LogRow } from "../lanes";
import { ink } from "../tokens";

const COLORS = [ink.lane1, ink.lane2, ink.lane3, ink.lane4, ink.lane5, ink.lane6];
export const laneColor = (color: number) => COLORS[color % COLORS.length]!;

const TRUNK = 10;
/** What is over or aside the line that someone looks at. */
const FAINT = 0.45;
const DASH = 3;

/** How wide the lines of these rows are. */
export const linesWidth = (rows: readonly LogRow[], step: number) => TRUNK * 2 + step * Math.max(0, ...rows.map(({ lane }) => (lane ? lane.column + 1 : 0)));

const BEND = 11;
/** Straight across from trunk, and then around a corner and down to the bottom, or the other way around. */
function bend(x: number, top: number, bottom: number, leaves: boolean): number[] {
  const size = Math.min(BEND, x - TRUNK, bottom - top);
  const points = leaves ? [TRUNK, top] : [x, top];
  for (let step = 0; step <= 8; step++) {
    const angle = (step / 8) * (Math.PI / 2);
    if (leaves) points.push(x - size + Math.sin(angle) * size, top + size - Math.cos(angle) * size);
    else points.push(x - size + Math.cos(angle) * size, bottom - size + Math.sin(angle) * size);
  }
  return leaves ? [...points, x, bottom] : [...points, TRUNK, bottom];
}

/** Pieces of a line, as long as the room between them. */
function dashes(points: readonly number[]): number[][] {
  const pieces: number[][] = [];
  let piece: number[] = [points[0]!, points[1]!];
  let left = DASH;
  let isDrawn = true;
  for (let index = 2; index < points.length; index += 2) {
    let [x, y] = [points[index - 2]!, points[index - 1]!];
    const [toX, toY] = [points[index]!, points[index + 1]!];
    let length = Math.hypot(toX - x, toY - y);
    while (length > 0) {
      const part = Math.min(left, length);
      x += ((toX - x) * part) / length;
      y += ((toY - y) * part) / length;
      length -= part;
      left -= part;
      if (isDrawn) piece.push(x, y);
      if (left > 0) continue;
      if (isDrawn) pieces.push(piece);
      isDrawn = !isDrawn;
      piece = [x, y];
      left = DASH;
    }
  }
  if (isDrawn && piece.length > 2) pieces.push(piece);
  return pieces;
}

const line = (points: number[], color: CanvasColor, isDashed: boolean, alpha = 1): Drawing[] =>
  (isDashed ? dashes(points) : [points]).map((part) => ({ points: part, stroke: 1.8, color, alpha }));

interface Piece {
  row: LogRow;
  index: number;
  /** The row of this moment. */
  nowAt: number;
  lanes: readonly Lane[];
  width: number;
  height: number;
  step: number;
  /** The only lane that isn't faint, if there is one. */
  aim?: string;
  /** Room for initials. */
  large?: boolean;
  /** The last row, with nothing older under it. */
  isEnd: boolean;
}

export function Lines({ row, index, nowAt, lanes, width, height, step, aim, large, isEnd }: Piece) {
  const mid = height / 2;
  const xOf = (lane: Lane) => TRUNK + step * (lane.column + 1);
  const shown = (lane?: Lane) => (aim && lane?.id !== aim ? FAINT : 1);
  const shapes: Drawing[] = [];
  if (index > 0 || large) shapes.push(...line([TRUNK, 0, TRUNK, mid], index <= nowAt ? "borderStrong" : "text", index <= nowAt));
  if (!isEnd) shapes.push(...line([TRUNK, mid, TRUNK, height], index < nowAt ? "borderStrong" : "text", index < nowAt));

  for (const lane of lanes) {
    if (index < lane.top || index > lane.bottom) continue;
    const x = xOf(lane);
    const color = laneColor(lane.color);
    const alpha = shown(lane) * (lane.ends === "merged" || lane.ends === "dropped" ? 0.6 : 1);
    const isTop = index === lane.top;
    if (!isTop) shapes.push(...line([x, 0, x, mid], color, index <= lane.latest && !(lane.live && index > nowAt), alpha));
    const isDashed = index < lane.latest && !(lane.live && index >= nowAt);
    if (index === lane.bottom && lane.starts) shapes.push(...line(bend(x, mid, height - 1, false), color, false, alpha));
    else if (isTop && (lane.ends === "merged" || lane.ends === "waiting")) shapes.push(...line(bend(x, mid, height, true), color, isDashed, alpha));
    else shapes.push(...line([x, mid, x, height], color, isDashed, alpha));
  }

  if (row.kind === "now") {
    shapes.push({ points: [0, mid, width, mid], stroke: 1.4, color: "info" });
    for (const lane of lanes) {
      if (!lane.live || index < lane.top || index > lane.bottom) continue;
      shapes.push({ circle: true, x: xOf(lane), y: mid, radius: 4, color: laneColor(lane.color), border: "surface", borderWidth: 1.5, alpha: shown(lane) });
    }
  } else shapes.push(...node(row, index, xOf, mid, width, !!large, shown(row.lane)));
  return <Canvas plain label="" width={width} height={height} shapes={shapes} />;
}

function node({ kind, lane, who }: LogRow, index: number, xOf: (lane: Lane) => number, y: number, width: number, isLarge: boolean, alpha: number): Drawing[] {
  const color: CanvasColor = lane ? laneColor(lane.color) : kind === "waiting" ? "warning" : "muted";
  const ring = (x: number, radius: number): Drawing => ({ circle: true, x, y, radius, color: "surface", border: color, borderWidth: 2, alpha });
  if (kind === "waiting") return [...(isLarge ? [{ points: [TRUNK, y, width - 7, y], stroke: 1.2, color, alpha: alpha * 0.6 }, ring(width - 4, 3)] : []), ring(TRUNK, 5)];
  if (kind === "merged") return [{ circle: true, x: TRUNK, y, radius: 7, color: "contrast", alpha }, { points: [TRUNK - 3, y + 0.2, TRUNK - 0.8, y + 2.4, TRUNK + 3.2, y - 2.2], stroke: 1.6, color: "onContrast", alpha }];
  // After its work got to trunk, there is no lane to be on.
  const x = lane && index >= lane.top ? xOf(lane) : TRUNK;
  if (kind === "started") return [ring(x, 4)];
  if (kind === "ended") return [{ circle: true, x, y, radius: 6, color: "surface" }, ...iconDrawing("close", x - 6, y - 6, 12, color)];
  if (kind === "pushed" && isLarge && who) return [{ circle: true, x, y, radius: 8, color, border: "surface", borderWidth: 1.5, alpha }, { x, y: y - 7, text: who[0]!.toUpperCase(), size: "xs", bold: true, align: "center", color: "surface", alpha }];
  return [{ circle: true, x, y, radius: 4, color, border: "surface", borderWidth: 1, alpha }];
}
