import { Surface, Text } from "doomed";

/** Output, code, or a conversation, exactly as it was. */
export function Plain({ label, children }: { label: string; children: string }) {
  return (
    <Surface label={label} color="surfaceLow" padding="sm">
      <Text size="xs" mono>{children}</Text>
    </Surface>
  );
}
