// The files of a change, in their folders or as a list.
import { Icon, Press, Stack, Surface, Text } from "doomed";
import { Caret, Count, FileRow, Room } from "./bits";
import { GROUPS, groupOf, sumOf, type FilePatch } from "./patch";

interface Folder {
  name: string;
  /** Up to and including its last slash. */
  path: string;
  folders: Folder[];
  files: FilePatch[];
}

/** Folders that only hold another folder become one row with it. */
export function treeOf(files: readonly FilePatch[]): Folder {
  const root: Folder = { name: "", path: "", folders: [], files: [] };
  for (const file of files) {
    let at = root;
    for (const name of file.path.split("/").slice(0, -1)) {
      let next = at.folders.find((one) => one.name === name);
      if (!next) at.folders.push((next = { name, path: `${at.path}${name}/`, folders: [], files: [] }));
      at = next;
    }
    at.files.push(file);
  }
  const flat = (folder: Folder): Folder => {
    const [only] = folder.folders;
    if (folder !== root && folder.files.length === 0 && folder.folders.length === 1 && only) return flat({ ...only, name: `${folder.name}/${only.name}` });
    return { ...folder, folders: folder.folders.map(flat) };
  };
  return flat(root);
}
/** Files and folders of a folder, by name. */
const inside = ({ folders, files }: Folder) =>
  [...folders.map((folder) => ({ at: folder.path, folder, file: undefined })), ...files.map((file) => ({ at: file.path, folder: undefined, file }))].sort((one, other) => (one.at < other.at ? -1 : 1));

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
            <Stack key={name} gap="none">
              <Surface color="surfaceLow" border="none" radius="sm" padding="none">
                <Press label={name} variant="ghost" compact width="fill" a11y={{ role: "button", expanded: isOpen(id) }} onPress={() => onToggle(id, !isOpen(id))}>
                  <Stack direction="row" gap="sm" align="center" end={<Count {...sumOf(some)} />}>
                    <Text size="sm" color="muted" truncate>{name}</Text>
                    <Text size="sm" color="muted" truncate>{String(some.length)}</Text>
                    <Caret open={isOpen(id)} />
                  </Stack>
                </Press>
              </Surface>
              <Room height={4} />
              {isOpen(id) && (props.flat ? some.map((file) => <Row key={file.path} file={file} props={props} folder />) : <Level folder={treeOf(some)} depth={0} props={props} />)}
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

function Level({ folder, depth, props }: { folder: Folder; depth: number; props: Props }) {
  return (
    <Stack gap="none">
      {inside(folder).map(({ at, folder: child, file }) => {
        if (file) return <Row key={at} file={file} props={props} inset={depth * 18} />;
        const id = `folder:${at}`;
        return (
          <Stack key={at} gap="none">
            <Press label={at} variant="ghost" compact width="fill" a11y={{ role: "button", expanded: props.isOpen(id) }} onPress={() => props.onToggle(id, !props.isOpen(id))}>
              <Stack direction="row" gap="none" align="center">
                {depth > 0 && <Room width={depth * 18} />}
                <Icon name={props.isOpen(id) ? "folderOpen" : "folder"} color="muted" />
                <Room width={8} />
                <Text size="sm" color="muted" truncate>{child!.name}</Text>
                <Room width={8} />
                <Caret open={props.isOpen(id)} />
              </Stack>
            </Press>
            {props.isOpen(id) && <Level folder={child!} depth={depth + 1} props={props} />}
          </Stack>
        );
      })}
    </Stack>
  );
}
