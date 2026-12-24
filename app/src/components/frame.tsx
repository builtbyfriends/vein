// The parts that every page is put together from.
import { Divider, Press, Scroll, Stack, Surface, Text, type Node } from "doomed";
import { Mark } from "./marks";
import type { Look } from "./words";

/** A thin bar at the top, and the page under it. */
export function Page({ title, back, action, children }: { title: string; back?: { label: string; onPress: () => void }; action?: Node; children?: Node }) {
  return (
    <Stack gap="none" height="fill" width="fill" label={title}>
      <Surface color="surface" padding="sm" radius="none" border="none">
        <Stack direction="row" gap="xs" align="center">
          {back && <Press label={back.label} variant="ghost" compact onPress={back.onPress} />}
          <Stack width="fill"><Surface padding="xs" radius="none" border="none"><Text size="sm" weight="medium" role="heading" truncate>{back ? `/ ${title}` : title}</Text></Surface></Stack>
          {action}
        </Stack>
      </Surface>
      <Divider />
      {children}
    </Stack>
  );
}

/** A column of text with room around it. */
export function Column({ label, width = 720, children }: { label: string; width?: number; children?: Node }) {
  return (
    <Scroll label={label} height="fill" width="fill">
      <Surface padding="md" radius="none" border="none">
        <Surface padding="md" radius="none" border="none">
          <Stack gap="lg" maxWidth={width}>{children}</Stack>
        </Surface>
      </Surface>
    </Scroll>
  );
}

/** The narrow column on the right of a page, with the facts about it. */
export function Rail({ children }: { children?: Node }) {
  return (
    <Surface label="Details" color="surface" width="sidebar" maxWidth={272} height="fill" padding="md" radius="none" border="none">
      <Scroll label="Facts" height="fill">
        <Stack gap="lg">{children}</Stack>
      </Scroll>
    </Surface>
  );
}

export function Fact({ label, children }: { label: string; children?: Node }) {
  return (
    <Stack gap="sm" label={label}>
      <Text size="xs" color="muted">{label}</Text>
      {children}
    </Stack>
  );
}

/** One line in a list. */
export function Row({ id, label, look, detail, end, onPress }: { id?: string; label: string; look: Look; detail?: string; end?: Node; onPress: () => void }) {
  return (
    <Press id={id} label={label} variant="ghost" compact width="fill" onPress={onPress}>
      <Stack direction="row" gap="sm" align="center">
        <Mark look={look} />
        <Stack width="fill"><Text size="sm" truncate>{label}</Text></Stack>
        {detail && <Text size="sm" color="muted">{detail}</Text>}
        {end}
      </Stack>
    </Press>
  );
}

/** Rows under a heading that says how many there are. */
export function Group({ title, many, children }: { title: string; many: number; children?: Node }) {
  return (
    <Stack gap="xs" label={title}>
      <Surface color="surfaceHigh" padding="xs" radius="sm" border="none">
        <Stack direction="row" gap="sm">
          <Text size="xs" weight="medium">{title}</Text>
          <Text size="xs" color="muted">{String(many)}</Text>
        </Stack>
      </Surface>
      <Stack gap="none">{children}</Stack>
    </Stack>
  );
}

export function Nothing({ title, detail }: { title: string; detail?: string }) {
  return (
    <Stack gap="xs">
      <Text size="sm" weight="medium">{title}</Text>
      {detail && <Text size="sm" color="muted">{detail}</Text>}
    </Stack>
  );
}
