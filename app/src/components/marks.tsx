// The small drawings: how something is doing, who did it, and Vein's own mark.
import { Canvas, Stack, Surface, Text, type Drawing } from "doomed";
import { MARKS } from "./bits";
import type { Look, Tone } from "./words";

const SIZE = 18;
const MID = SIZE / 2;

function half(): number[] {
  const points = [MID, MID];
  for (let step = 0; step <= 12; step++) {
    const angle = -Math.PI / 2 + (Math.PI * step) / 12;
    points.push(MID + Math.cos(angle) * 3.4, MID + Math.sin(angle) * 3.4);
  }
  return points;
}
const HALF = half();

/** As tall as a line of text, so that it sits level with one. */
export function Mark({ look: { label, tone, shape } }: { look: Look }) {
  const ring: Drawing = { circle: true, x: MID, y: MID, radius: 6, color: "surface", border: MARKS[tone], borderWidth: 1.6 };
  const disc: Drawing = { circle: true, x: MID, y: MID, radius: 6.8, color: MARKS[tone] };
  const shapes: Record<Look["shape"], Drawing[]> = {
    ring: [ring],
    half: [ring, { points: HALF, fill: MARKS[tone], stroke: 0, color: MARKS[tone] }],
    done: [disc, { points: [6, 9.2, 8.2, 11.4, 12.2, 6.8], stroke: 1.7, color: "background" }],
    alert: [disc, { points: [9, 5.4, 9, 9.6], stroke: 1.8, color: "background" }, { circle: true, x: 9, y: 12.3, radius: 1.1, color: "background" }],
    off: [ring, { points: [6.8, 6.8, 11.2, 11.2], stroke: 1.6, color: MARKS[tone] }, { points: [11.2, 6.8, 6.8, 11.2], stroke: 1.6, color: MARKS[tone] }],
  };
  return <Canvas plain label={label} width={SIZE} height={SIZE} shapes={shapes[shape]} />;
}

const FACES = [0x7a5cc7, 0x2f7d8c, 0xb0562f, 0x4a7a3a, 0xa8476f, 0x4b67b5, 0x8a6a1f];

/** Always the same color for the same name. */
export function Face({ name }: { name: string }) {
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  return (
    <Canvas
      plain
      label={name}
      width={SIZE}
      height={SIZE}
      shapes={[
        { circle: true, x: MID, y: MID, radius: MID, color: FACES[sum % FACES.length]! },
        { x: MID, y: 2.5, text: name.slice(0, 1).toUpperCase(), size: "xs", bold: true, align: "center", color: 0xffffff },
      ]}
    />
  );
}

export function Who({ name, muted = true }: { name: string; muted?: boolean }) {
  return (
    <Stack direction="row" gap="sm" align="center">
      <Face name={name} />
      <Text size="sm" color={muted ? "muted" : undefined}>{name}</Text>
    </Stack>
  );
}

export function Tag({ label, tone }: { label: string; tone: Tone }) {
  return (
    <Surface color={tone === "muted" ? "control" : tone} padding="xs" radius="full" border="none">
      <Text size="xs">{label}</Text>
    </Surface>
  );
}

/** A trunk with a branch that comes straight back to it. */
export function Logo() {
  return (
    <Canvas
      plain
      label="Vein"
      width={20}
      height={20}
      shapes={[
        { box: true, x: 0, y: 0, width: 20, height: 20, radius: 6, color: "contrast" },
        { points: [7, 4.5, 7, 15.5], stroke: 1.8, color: "onContrast" },
        { points: [7, 6.5, 10.5, 8, 13, 10, 10.5, 12, 7, 13.5], stroke: 1.8, color: "onContrast" },
      ]}
    />
  );
}
