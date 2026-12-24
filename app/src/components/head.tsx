// The parts at the top of the Overview and the Guide.
import { Stack, Text } from "doomed";
import { Face } from "./bits";

export function Title({ title, agent, trunk, from }: { title: string; agent: string; trunk: string; from: string }) {
  return (
    <Stack gap="sm">
      <Text size="xl" role="heading" weight="medium">{title}</Text>
      <Stack direction="row" gap="sm" align="center">
        <Face name={agent || "Vein"} person={false} />
        <Text size="sm" weight="medium" truncate>{agent || "Vein"}</Text>
        <Text size="xs" color="muted" mono truncate>{`· ${trunk} ← ${from}`}</Text>
      </Stack>
    </Stack>
  );
}
