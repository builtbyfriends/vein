// The marks at the left edge of a long page, one for each place to go to.
import { Canvas, Stack, type Drawing } from "doomed";
import { ink } from "../tokens";

const APART = 12;

export function Ticks({ names, now, onPick }: { names: readonly string[]; now: number; onPick: (index: number) => void }) {
  const shapes = names.map((_, index): Drawing => ({ box: true, x: 4, y: index * APART + 5, width: 8, height: index === now ? 2 : 1, color: index === now ? "text" : ink.off }));
  return (
    <Stack width="fill" maxWidth={14} height="fill" justify="center">
      <Stack
        label="Jump to"
        gap="none"
        cursor="pointer"
        dragSlop={0}
        onDragEnd={({ ratioY, cancelled }) => {
          const index = Math.floor(ratioY * names.length);
          if (!cancelled && names[index] !== undefined) onPick(index);
        }}
      >
        <Canvas plain label={names[now] ?? ""} width={14} height={Math.max(1, names.length * APART)} shapes={shapes} />
      </Stack>
    </Stack>
  );
}
