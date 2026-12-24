// The files of a change, in their folders or as a list. Pierre's tree says which rows there are.
import { FileTree, type FileTreeVisibleRow } from "@pierre/trees";
import { Icon, Press, Stack, Surface, Text } from "doomed";
import { Caret, Count, FileRow, Room } from "./bits";
import { GROUPS, groupOf, sumOf, type FilePatch } from "./patch";

/** Folders that only hold another folder are one row with it. */
function rowsOf(files: readonly FilePatch[], isOpen: (path: string) => boolean): readonly FileTreeVisibleRow[] {
  const tree = new FileTree({ paths: files.map(({ path }) => path), flattenEmptyDirectories: true, initialExpansion: "open", sort: (one, other) => (one.path < other.path ? -1 : 1) });
  tree.setExpandedPaths(tree.getExpandedPaths().filter(isOpen));
  return tree.getVisibleRows(0, tree.getVisibleCount() - 1);
}

/** The files in the order that they have in the tree. */
export const inOrder = (files: readonly FilePatch[]): FilePatch[] => GROUPS.flatMap((group) => files.filter(({ path }) => groupOf(path) === group).toSorted((one, other) => (one.path < other.path ? -1 : 1)));

interface Props {
  files: readonly FilePatch[];
  current: string;
  flat: boolean;
  grouped: boolean;
  counts: boolean;
  isOpen: (id: string) => boolean;
  onToggle: (id: string, open: boolean) => void;
  onPick: (path: string) => void;
}

export function Files(props: Props) {
  const { files, grouped, isOpen, onToggle } = props;
  const groups = grouped ? GROUPS.map((name) => ({ name, some: files.filter(({ path }) => groupOf(path) === name) })) : [{ name: "All files", some: [...files] }];
  return (
    <Stack gap="xs">
      {groups.map(({ name, some }) => {
        const id = `group:${name}`;
        return (
          some.length > 0 && (
            <Stack key={name} gap="xs">
              <Surface color="surfaceLow" border="none" radius="sm" padding="none">
                <Press label={name} variant="ghost" compact width="fill" a11y={{ role: "button", expanded: isOpen(id) }} onPress={() => onToggle(id, !isOpen(id))}>
                  <Stack direction="row" gap="sm" align="center" end={<Count {...sumOf(some)} />}>
                    <Text size="sm" color="muted" truncate>{name}</Text>
                    <Text size="sm" color="muted" truncate>{String(some.length)}</Text>
                    <Caret open={isOpen(id)} />
                  </Stack>
                </Press>
              </Surface>
              {isOpen(id) && (props.flat ? <Stack gap="none">{some.map((file) => <Row key={file.path} file={file} props={props} folder />)}</Stack> : <Tree files={some} props={props} />)}
            </Stack>
          )
        );
      })}
      {files.length === 0 && <Surface color="surface" border="none" padding="sm"><Text size="sm" color="muted">No files match</Text></Surface>}
    </Stack>
  );
}

const Row = ({ file, props, inset, folder = false }: { key?: string; file: FilePatch; props: Props; inset?: number; folder?: boolean }) => (
  <FileRow file={file} on={file.path === props.current} counts={props.counts} folder={folder} inset={inset} onPress={() => props.onPick(file.path)} />
);

function Tree({ files, props }: { files: readonly FilePatch[]; props: Props }) {
  const at = new Map(files.map((file) => [file.path, file]));
  return (
    <Stack gap="none">
      {rowsOf(files, (path) => props.isOpen(`folder:${path}`)).map(({ path, name, depth, flattenedSegments, isExpanded }) => {
        const file = at.get(path);
        if (file) return <Row key={path} file={file} props={props} inset={depth * 18} />;
        return (
          <Press key={path} label={path} variant="ghost" compact width="fill" a11y={{ role: "button", expanded: isExpanded }} onPress={() => props.onToggle(`folder:${path}`, !isExpanded)}>
            <Stack direction="row" gap="none" align="center">
              {depth > 0 && <Room width={depth * 18} />}
              <Stack direction="row" gap="sm" align="center">
                <Icon name={isExpanded ? "folderOpen" : "folder"} color="muted" />
                <Text size="sm" color="muted" truncate>{flattenedSegments?.map((segment) => segment.name).join("/") ?? name}</Text>
                <Caret open={isExpanded} />
              </Stack>
            </Stack>
          </Press>
        );
      })}
    </Stack>
  );
}
