// The frame of every page, and the rows that its lists are made of.
import { Press, Scroll, Stack, Surface, Text, type Node } from "doomed";
import { Tag } from "./tag";

export function Page({ title, detail, back, action, wide = false, children }: { title: string; detail?: string; back?: { label: string; onPress: () => void }; action?: Node; wide?: boolean; children?: Node }) {
  return (
    <Scroll label={title} height="fill" width="fill">
      <Surface color="surfaceLow" padding="md" radius="none" border="none">
        <Stack gap="lg" maxWidth={wide ? 1120 : 800}>
          <Stack gap="sm">
            {back && (
              <Stack direction="row">
                <Press label={`Back to ${back.label}`} variant="ghost" compact onPress={back.onPress} />
              </Stack>
            )}
            <Stack
              direction="row"
              align="center"
              gap="md"
              start={
                <Stack gap="xs">
                  <Text size="xl" role="heading">{title}</Text>
                  {detail && <Text color="muted">{detail}</Text>}
                </Stack>
              }
              end={action}
            />
          </Stack>
          {children}
        </Stack>
      </Surface>
    </Scroll>
  );
}

export function Row({ label, title, detail, badge, onPress }: { label: string; title: string; detail: string; badge?: { label: string; color?: "info" | "success" | "warning" | "danger" }; onPress: () => void }) {
  return (
    <Press label={label} variant="ghost" width="fill" onPress={onPress}>
      <Stack
        direction="row"
        align="center"
        gap="md"
        start={
          <Stack gap="xs">
            <Text maxLines={2}>{title}</Text>
            <Text size="sm" color="muted" maxLines={1}>{detail}</Text>
          </Stack>
        }
        end={badge && <Tag label={badge.label} color={badge.color} />}
      />
    </Press>
  );
}

export function Nothing({ children }: { children: string }) {
  return <Text color="muted">{children}</Text>;
}
