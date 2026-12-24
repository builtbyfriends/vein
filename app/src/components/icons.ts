// The icons that Doomed doesn't have, drawn on 16 by 16.
import { registerIcon, type IconPart } from "doomed";

const line = (...points: number[]): IconPart => ({ kind: "line", points, stroke: 1.3 });
const dot = (x: number, y: number, r: number): IconPart => ({ kind: "box", x: x - r, y: y - r, w: r * 2, h: r * 2, r });

function ring(x: number, y: number, radius: number, from = 0, to = 1): IconPart {
  const points: number[] = [];
  const steps = Math.max(6, Math.round(24 * (to - from)));
  for (let step = 0; step <= steps; step++) {
    const angle = 2 * Math.PI * (from + ((to - from) * step) / steps);
    points.push(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
  }
  return line(...points);
}
const star: number[] = [];
for (let point = 0; point <= 10; point++) {
  const [angle, far] = [-Math.PI / 2 + (Math.PI * point) / 5, point % 2 ? 2.7 : 6];
  star.push(8 + far * Math.cos(angle), 8.4 + far * Math.sin(angle));
}
const frame = [line(4, 2.5, 12, 2.5, 13.5, 4, 13.5, 12, 12, 13.5, 4, 13.5, 2.5, 12, 2.5, 4, 4, 2.5)];

const circle = (x: number, y: number, radius: number) => {
  const part = ring(x, y, radius);
  return part.kind === "line" ? [...(part.points ?? [])] : [];
};
/** A pull request. `ChangeIcon` also draws it, in a color of its own. */
export const CHANGE: readonly number[][] = [circle(3.8, 3.8, 1.7), circle(12.2, 12.2, 1.7), [3.8, 5.6, 3.8, 14], [12.2, 10.4, 12.2, 5, 11.4, 3.8, 10.2, 3.6, 8.2, 3.6]];

const ICONS: Record<string, IconPart[]> = {
  change: CHANGE.map((points) => line(...points)),
  history: [ring(8.4, 8, 5.4, -0.42, 0.42), line(2.4, 3.4, 3, 6.2, 5.8, 5.6), line(8.4, 5, 8.4, 8, 10.6, 9.2)],
  previous: [line(9.8, 3.8, 5.8, 8, 9.8, 12.2)],
  next: [line(6.2, 3.8, 10.2, 8, 6.2, 12.2)],
  display: [...[4.6, 11.4].map((y) => line(4.6, y - 2, 11.4, y - 2, 13, y - 1, 13, y + 1, 11.4, y + 2, 4.6, y + 2, 3, y + 1, 3, y - 1, 4.6, y - 2)), dot(5.6, 4.6, 1), dot(10.4, 11.4, 1)],
  compose: [line(8, 3, 4, 3, 3, 4, 3, 12, 4, 13, 12, 13, 13, 12, 13, 8), line(6.6, 9.4, 7, 7.4, 11.8, 2.6, 13.4, 4.2, 8.6, 9, 6.6, 9.4)],
  star: [line(...star)],
  link: [line(6.8, 9.2, 9.2, 6.8), line(7.4, 4.8, 9, 3.2, 11, 3, 13, 5, 12.8, 7, 11.2, 8.6), line(8.6, 11.2, 7, 12.8, 5, 13, 3, 11, 3.2, 9, 4.8, 7.4)],
  expand: [...frame, line(8.8, 5, 11, 5, 11, 7.2), line(11, 5, 5, 11), line(5, 8.8, 5, 11, 7.2, 11)],
  pointer: [line(3, 3, 13.4, 7, 8.8, 8.8, 7, 13.4, 3, 3)],
  spark: [line(8, 2, 9.2, 6.8, 14, 8, 9.2, 9.2, 8, 14, 6.8, 9.2, 2, 8, 6.8, 6.8, 8, 2)],
  comment: [ring(8.2, 7.8, 5.4, -0.32, 0.6), line(3.9, 11, 3, 13.4, 5.6, 12.6)],
  commit: [ring(8, 8, 2.8), line(1.5, 8, 5.2, 8), line(10.8, 8, 14.5, 8)],
  tree: [line(3.4, 2.6, 3.4, 12, 7, 12), line(3.4, 5.6, 7, 5.6), line(7.4, 4, 13, 4, 13, 7.2, 7.4, 7.2, 7.4, 4), line(7.4, 10.4, 13, 10.4, 13, 13.6, 7.4, 13.6, 7.4, 10.4)],
  folder: [line(2, 12.6, 2, 3.6, 6.2, 3.6, 7.6, 5.2, 14, 5.2, 14, 12.6, 2, 12.6)],
  folderOpen: [line(2.4, 12.8, 1.8, 12, 1.8, 4, 2.6, 3.2, 5.8, 3.2, 7.2, 4.8, 12, 4.8, 12.6, 5.4, 12.6, 6.8), line(2.4, 12.8, 4.4, 6.8, 14.6, 6.8, 12.6, 12.8, 2.4, 12.8)],
  braces: [line(6, 3, 4.6, 3, 4, 3.8, 4, 6.8, 2.6, 8, 4, 9.2, 4, 12.2, 4.6, 13, 6, 13), line(10, 3, 11.4, 3, 12, 3.8, 12, 6.8, 13.4, 8, 12, 9.2, 12, 12.2, 11.4, 13, 10, 13)],
  script: [...frame, line(4.4, 6, 7.8, 6), line(6.1, 6, 6.1, 10.8), line(11.6, 6.4, 10.8, 6, 9.6, 6, 9.2, 7, 9.6, 8.2, 11.2, 8.6, 11.7, 9.8, 11, 10.8, 9.8, 10.8, 9, 10.4)],
  shell: [...frame, line(5, 6, 7, 8, 5, 10), line(8.4, 10.4, 11, 10.4)],
  page: [line(3.6, 2.4, 12.4, 2.4, 12.4, 13.6, 3.6, 13.6, 3.6, 2.4), line(6, 5.6, 10, 5.6), line(6, 8, 10, 8), line(6, 10.4, 8.6, 10.4)],
  gear: [line(8, 1.8, 14.2, 8, 8, 14.2, 1.8, 8, 8, 1.8), line(6.4, 5.4, 9.4, 8.4), dot(6.4, 5.8, 1), dot(9.6, 8.6, 1), dot(6.4, 10.2, 1)],
  split: [...frame, line(8, 2.5, 8, 13.5)],
  unified: [...frame, line(2.5, 8, 13.5, 8)],
  copy: [line(5.4, 5.4, 13, 5.4, 13, 13, 5.4, 13, 5.4, 5.4), line(10.6, 5, 10.6, 3, 3, 3, 3, 10.6, 5, 10.6)],
  close: [line(4.2, 4.2, 11.8, 11.8), line(11.8, 4.2, 4.2, 11.8)],
  down: [line(8, 3.4, 8, 12.4), line(4.6, 9, 8, 12.4, 11.4, 9)],
  leave: [line(6.6, 2.8, 3, 2.8, 3, 13.2, 6.6, 13.2), line(7, 8, 13.4, 8), line(10.6, 5.2, 13.4, 8, 10.6, 10.8)],
  home: [line(2.6, 7.4, 8, 2.8, 13.4, 7.4), line(3.8, 6.6, 3.8, 13.2, 12.2, 13.2, 12.2, 6.6)],
  alert: [ring(8, 8, 5.6), line(8, 5, 8, 8.6), dot(8, 10.8, 0.8)],
};
for (const [name, parts] of Object.entries(ICONS)) registerIcon(name, parts);

export function iconOf(path: string): string {
  if (/\.[cm]?[jt]sx?$/.test(path)) return "script";
  if (/\.(jsonc?|ya?ml|toml|lock)$/.test(path)) return "braces";
  if (/\.(sh|bash|zsh|sql)$/.test(path)) return "shell";
  if (/(^|\/)\.[\w]+$/.test(path)) return "gear";
  return "page";
}
