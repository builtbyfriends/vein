import { Stack, Text } from "doomed";
import { ago, line } from "./words";

export interface Entry {
  id: string;
  at: number;
  actor: string;
  text: string;
  body: string;
}

/** What happened, in the order that it is given. */
export function Timeline({ entries, now, label, short = false }: { entries: readonly Entry[]; now: number; label: string; short?: boolean }) {
  return (
    <Stack gap="md" label={label}>
      {entries.map((entry) => (
        <Stack key={entry.id} gap="xs">
          <Text size="sm" color="muted">{line(`${entry.actor} ${entry.text}`, ago(now, entry.at))}</Text>
          {entry.body && <Text maxLines={short ? 2 : undefined}>{entry.body}</Text>}
        </Stack>
      ))}
    </Stack>
  );
}
