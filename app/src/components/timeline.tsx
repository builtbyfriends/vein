import { Stack, Text } from "doomed";
import { Face } from "./marks";
import { Prose } from "./prose";
import { ago, line } from "./words";

export interface Entry {
  id: string;
  at: number;
  actor: string;
  text: string;
  body: string;
}

/** What happened, in the order that it is given. */
export function Timeline({ entries, now, label }: { entries: readonly Entry[]; now: number; label: string }) {
  return (
    <Stack gap="md" label={label}>
      {entries.map((entry) => (
        <Stack key={entry.id} direction="row" gap="sm">
          <Face name={entry.actor} />
          <Stack gap="xs" width="fill">
            <Stack direction="row" gap="xs">
              <Text size="sm" weight="medium">{entry.actor}</Text>
              <Text size="sm" color="muted">{line(entry.text, ago(now, entry.at))}</Text>
            </Stack>
            {entry.body && <Prose>{entry.body}</Prose>}
          </Stack>
        </Stack>
      ))}
    </Stack>
  );
}
