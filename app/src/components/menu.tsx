// The rows of the menus on the review page.
import { Canvas, Divider, Icon, Press, Stack, Text } from "doomed";
import { Check, Pill, Room } from "./bits";

export interface Entry {
  icon: string;
  label: string;
  detail?: string;
  color?: "danger";
  onPress: () => void;
}

/** Groups with a line between them. */
export function Entries({ groups }: { groups: readonly (readonly (Entry | false | undefined)[])[] }) {
  const shown = groups.map((group) => group.filter((one) => !!one)).filter((group) => group.length > 0);
  return (
    <Stack gap="xs">
      {shown.map((group, index) => (
        <Stack key={index} gap="xs">
          {index > 0 && <Divider />}
          <Stack gap="none">
            {group.map(({ icon, label, detail, color, onPress }) => (
              <Press key={label} label={label} variant="ghost" compact width="fill" onPress={onPress}>
                <Stack direction="row" gap="none" align="center" end={detail ? <Text size="xs" color="muted" truncate>{detail}</Text> : undefined}>
                  <Room height={22} />
                  <Icon name={icon} color={color ?? "muted"} />
                  <Room width={10} />
                  <Text size="sm" color={color} truncate>{label}</Text>
                  <Room width={20} />
                </Stack>
              </Press>
            ))}
          </Stack>
        </Stack>
      ))}
    </Stack>
  );
}

export function Setting({ label, on, onFlip }: { key?: string; label: string; on: boolean; onFlip: () => void }) {
  return (
    <Press label={label} variant="ghost" compact width="fill" a11y={{ role: "switch", checked: on }} onPress={onFlip}>
      <Stack direction="row" gap="none" align="center">
        <Stack width="fill"><Text size="sm" color="muted" truncate>{label}</Text></Stack>
        <Canvas plain label="" width={22} height={22} shapes={[{ box: true, x: 0, y: 4, width: 22, height: 14, radius: 7, color: on ? "accent" : 0x626366 }, { circle: true, x: on ? 15 : 7, y: 11, radius: 5, color: 0xffffff }]} />
      </Stack>
    </Press>
  );
}

/** Two choices, for what a switch wouldn't explain. The second one is the one that is `on`. */
export function Either({ label, choices, on, onFlip }: { label: string; choices: readonly [string, string]; on: boolean; onFlip: () => void }) {
  return (
    <Stack direction="row" gap="none" align="center" label={label}>
      <Room width={9} height={32} />
      <Stack width="fill"><Text size="sm" color="muted" truncate>{label}</Text></Stack>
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
      <Stack gap="none" width="fill">
        <Room height={5} />
        <Text size="sm" truncate>{title}</Text>
        <Text size="xs" mono color="muted" truncate>{detail}</Text>
        <Room height={6} />
      </Stack>
      <Room width={6} />
    </Stack>
  );
}
