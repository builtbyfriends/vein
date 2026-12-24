// The rows of the settings and of the commits.
import { Canvas, Press, Stack, Text } from "doomed";
import { ink } from "../tokens";
import { Check, Pill } from "./bits";

export function Setting({ label, on, onFlip }: { key?: string; label: string; on: boolean; onFlip: () => void }) {
  return (
    <Press label={label} variant="ghost" compact width="fill" a11y={{ role: "switch", checked: on }} onPress={onFlip}>
      <Stack direction="row" gap="lg" align="center">
        <Stack width="fill"><Text size="sm" color="muted" truncate>{label}</Text></Stack>
        <Canvas plain label="" width={22} height={22} shapes={[{ box: true, x: 0, y: 4, width: 22, height: 14, radius: 7, color: on ? "accent" : ink.off }, { circle: true, x: on ? 15 : 7, y: 11, radius: 5, color: 0xffffff }]} />
      </Stack>
    </Press>
  );
}

/** Two choices, for what a switch wouldn't explain. The second one is the one that is `on`. */
export function Either({ label, choices, on, onFlip }: { label: string; choices: readonly [string, string]; on: boolean; onFlip: () => void }) {
  return (
    <Stack direction="row" gap="none" align="center" label={label} minHeight={32}>
      <Stack width="fill" padding={{ x: "sm", y: "none" }}><Text size="sm" color="muted" truncate>{label}</Text></Stack>
      {choices.map((choice, index) => {
        const isOn = (index === 1) === on;
        return <Pill key={choice} label={choice} on={isOn} bare onPress={() => !isOn && onFlip()} />;
      })}
    </Stack>
  );
}

export function CommitRow({ title, detail, on, onPress }: { key?: string; title: string; detail: string; on: boolean; onPress: () => void }) {
  return (
    <Stack direction="row" gap="none">
      <Check label="" name={title} on={on} onPress={onPress} />
      <Stack gap="none" width="fill" padding={{ x: "none", y: "xs" }}>
        <Text size="sm" truncate>{title}</Text>
        <Text size="xs" mono color="muted" truncate>{detail}</Text>
      </Stack>
    </Stack>
  );
}
