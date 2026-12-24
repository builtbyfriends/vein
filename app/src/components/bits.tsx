// The small parts that the review page is made of.
import { Avatar, Canvas, Icon, Menu, Overlay, Press, Stack, Surface, Text, iconDrawing, type CanvasColor, type Drawing, type MenuItem, type Node, type Placement, type Signal } from "doomed";
import { ink } from "../tokens";
import { iconOf } from "./icons";
import { nameOf, folderOf, type FilePatch } from "./patch";
import type { Tone } from "./words";

/** Room on one side of a row. Between things and all around them, use `gap` and `padding`. */
export const Room = ({ width }: { width: number }) => <Canvas plain label="" width={width} height={1} shapes={[]} />;

// Linear draws marks in fuller colors than text.
export const MARKS: Record<Tone, CanvasColor> = { success: 0x27a644, info: 0x5e6ad2, warning: 0xd29a00, danger: 0xe5484d, muted: "muted" };
export const ChangeIcon = ({ label = "Change", tone = "success" }: { label?: string; tone?: Tone }) => (
  <Canvas plain label={label} width={16} height={16} shapes={iconDrawing("change", 0, 0, 16, MARKS[tone])} />
);

/** Takes what is left in a row or a column. */
export const Rest = () => <Stack width="fill" height="fill" />;

export function Pill({ id, label, icon, count, on, main, bare, onPress }: { id?: string; label: string; icon?: string; count?: string | number; on?: boolean; main?: boolean; bare?: boolean; onPress: () => void }) {
  return (
    <Stack>
      <Press id={id} label={label} compact radius="full" selected={on} variant={main ? "default" : on || bare ? "ghost" : "outline"} color={main ? "accent" : undefined} onPress={onPress}>
        <Stack direction="row" gap="sm" align="center">
          {icon && <Icon name={icon} color={on || main ? undefined : "muted"} />}
          <Text size="sm" weight={main ? "medium" : undefined} color={on || main ? undefined : "muted"} truncate>{label}</Text>
          {count !== undefined && <Text size="sm" color="muted" truncate>{String(count)}</Text>}
        </Stack>
      </Press>
    </Stack>
  );
}

/** A button that opens a `Menu`, and only has an icon. */
export const MenuTool = ({ icon, ...menu }: { id: string; label: string; triggerLabel?: string; icon: string; items: readonly MenuItem[] }) => (
  <Menu {...menu} placement="bottom-end" trigger={<Icon name={icon} color="muted" />} />
);

/** Only an icon. The label is for agents and screen readers. */
export function Tool({ id, label, icon, on, off, color = "muted", onPress }: { id?: string; label: string; icon: string; on?: boolean; off?: boolean; color?: "muted" | "text" | Signal; onPress: () => void }) {
  return (
    <Stack>
      <Press id={id} label={label} variant="ghost" compact selected={on} disabled={off} onPress={onPress}><Icon name={icon} color={off ? undefined : color} /></Press>
    </Stack>
  );
}

export function Check({ label, name, on, onPress }: { label: string; name?: string; on: boolean; onPress: () => void }) {
  const box: Drawing = { box: true, x: 0.5, y: 0.5, width: 13, height: 13, radius: 4, color: on ? "accent" : "surface", border: on ? "accent" : 0x626366 };
  const tick: Drawing = { points: [3.8, 7.2, 6, 9.4, 10.2, 4.8], stroke: 1.5, color: 0xffffff };
  return (
    <Stack>
      <Press label={name ?? label} variant="ghost" compact a11y={{ role: "checkbox", checked: on }} onPress={onPress}>
        <Stack direction="row" gap="sm" align="center">
          <Canvas plain label="" width={14} height={14} shapes={on ? [box, tick] : [box]} />
          {label && <Text size="sm" color="muted" truncate>{label}</Text>}
        </Stack>
      </Press>
    </Stack>
  );
}

const PEOPLE = 0x2f72b6;
const AGENTS = 0x3f7d55;
export const Face = ({ name, person }: { name: string; person: boolean }) => <Avatar name={name} size={18} color={person ? PEOPLE : AGENTS} />;

export const Count = ({ added, removed }: { added: number; removed: number }) => (
  <Stack direction="row" gap="xs">
    {(added > 0 || !removed) && <Text size="sm" color="success" truncate>{`+${added.toLocaleString("en")}`}</Text>}
    {removed > 0 && <Text size="sm" color="danger" truncate>{`−${removed.toLocaleString("en")}`}</Text>}
  </Stack>
);

export const Caret = ({ open }: { open: boolean }) => (
  <Canvas plain label="" width={10} height={10} shapes={[{ points: open ? [2, 3.4, 8, 3.4, 5, 7.4] : [3.4, 2, 3.4, 8, 7.4, 5], stroke: 0, fill: "muted", color: "muted" }]} />
);

export function FileName({ file, folder = true }: { file: FilePatch; folder?: boolean }) {
  return (
    <Stack direction="row" gap="sm" align="center">
      <Icon name={iconOf(file.path)} color="muted" />
      <Text size="sm" color={file.isNew ? ink.newFile : file.isGone ? "danger" : undefined} truncate>{nameOf(file.path)}</Text>
      <Stack width="fill">{folder && <Text size="sm" color="muted" truncate>{folderOf(file.path)}</Text>}</Stack>
    </Stack>
  );
}

export function FileRow({ file, on, counts = true, folder, inset = 0, onPress }: { key?: string; file: FilePatch; on: boolean; counts?: boolean; folder?: boolean; inset?: number; onPress: () => void }) {
  return (
    <Press label={file.path} variant="ghost" compact width="fill" selected={on} onPress={onPress}>
      <Stack direction="row" gap="none" align="center" end={counts && <Count added={file.added} removed={file.removed} />}>
        {inset > 0 && <Room width={inset} />}
        <FileName file={file} folder={folder} />
      </Stack>
    </Press>
  );
}

const BADGE: Record<string, number> = { P0: 0xb4232b, P1: 0xb44b23, P2: 0x8a6d1c, P3: 0x4b5563 };
export const Priority = ({ level }: { level: string }) => (
  <Canvas plain label={level} width={26} height={18} shapes={[{ box: true, x: 0, y: 0, width: 26, height: 18, radius: 5, color: BADGE[level] ?? 0x4b5563 }, { x: 13, y: 3, text: level, size: "xs", bold: true, align: "center", color: 0xffffff }]} />
);

/** A panel over the page, next to the element that it's about. */
export const Over = ({ anchor, label, placement, maxWidth, onDismiss, children }: { anchor: string; label: string; placement: Placement; maxWidth?: number; onDismiss: () => void; children?: Node }) => (
  <Overlay kind="popover" open label={label} anchor={anchor} placement={placement} maxWidth={maxWidth} onDismiss={onDismiss}>
    <Surface label={label} color="surfaceHigh" border="strong" radius="lg" padding="sm" shadow="lg">{children}</Surface>
  </Overlay>
);
