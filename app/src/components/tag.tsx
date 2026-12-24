import { Surface, Text } from "doomed";

/** Like Doomed's Badge, and gray without a color, for what needs no attention. */
export function Tag({ label, color }: { label: string; color?: "info" | "success" | "warning" | "danger" }) {
  return (
    <Surface color={color ?? "control"} padding="xs" radius="full">
      <Text size="xs">{label}</Text>
    </Surface>
  );
}
