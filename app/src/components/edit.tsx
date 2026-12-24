// What a line was before someone edited it, over the line as it is now.
import { Stack } from "doomed";
import { Over, Room } from "./bits";
import { Code, editId, widthOfText } from "./code";
import { blended, type Edit } from "./edits";
import type { FilePatch } from "./patch";

const none = () => {};

/** The edit that this id stands for, if it's in these files. */
export function editAt(files: FilePatch[], id: string): { file: FilePatch; edit: Edit } | undefined {
  for (const file of files) {
    if (!id.startsWith(editId(file, ""))) continue;
    for (const edit of blended(file).edits.values()) if (editId(file, edit.now.now) === id) return { file, edit };
  }
  return undefined;
}

export function EditCard({ file, edit, onDismiss }: { file: FilePatch; edit: Edit; onDismiss: () => void }) {
  const width = Math.min(860, widthOfText(Math.max(edit.old.text.length, edit.now.text.length)));
  return (
    <Over anchor={editId(file, edit.now.now)} label="What changed in this line" placement="top-start" maxWidth={900} onDismiss={onDismiss}>
      <Stack gap="none" maxWidth={width}>
        <Room width={width} />
        <Code file={file} files={[]} lines={[edit.old, edit.now]} style="regular" open="" wrap={false} names={false} target={0} near={() => true} onName={none} onLine={none} onEdit={none} />
      </Stack>
    </Over>
  );
}
