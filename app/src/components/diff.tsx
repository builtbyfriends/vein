// Changed files to only read, outside of the review pages. They remember by themselves what someone opened.
import { Divider, Press, Stack, Surface, defineInteraction, flag, list, map, text } from "doomed";
import { bandsOf } from "./bands";
import { Caret, Count, FileName } from "./bits";
import { EditCard, editAt } from "./edit";
import { Bands, type Hands, type Look } from "./file";
import { filesOf, type FilePatch } from "./patch";

const none = () => {};
const READ_ONLY: Omit<Hands, "toggle" | "edit"> = { goTo: none, read: none, draft: none, closeDraft: none, send: none };
const LOOK: Look = { now: 0, split: false, wrap: false, names: false, counts: false, edit: "" };

/** The code of one file. A press on a removed or an edited line shows what it was. */
export const FileCode = defineInteraction("file-code", {
  state: { open: list(text()), edit: text() },
  transitions: {
    toggle: (s, { id }: { id: string }) => {
      s.open = s.open.includes(id) ? s.open.filter((one) => one !== id) : [...s.open, id];
    },
    edit: (s, { id }: { id: string }) => {
      s.edit = s.edit === id ? "" : id;
    },
  },
  view: (s, send, { file }: { id: string; file: FilePatch }) => {
    const bands = bandsOf(file, { threads: [], opened: Object.fromEntries(s.open.map((id) => [id, true])), onlyThreads: false, target: 0, split: false });
    const edit = s.edit && editAt([file], s.edit);
    const hands: Hands = { ...READ_ONLY, toggle: (id) => send.toggle({ id }), edit: (id) => send.edit({ id }) };
    return (
      <Stack gap="none">
        <Bands lineId="" file={file} files={[]} bands={bands} target={0} top={0} look={{ ...LOOK, edit: s.edit }} isOpen={(id) => s.open.includes(id)} drafts={{}} near={() => true} hands={hands} />
        {edit && <EditCard {...edit} onDismiss={() => send.edit({ id: "" })} />}
      </Stack>
    );
  },
});

/** After this many lines, files are folded. */
const MANY = 400;

export const Diff = defineInteraction("diff-to-read", {
  /** What someone opened or folded, by path. */
  state: { open: map(flag()) },
  transitions: {
    toggle: (s, { path, open }: { path: string; open: boolean }) => {
      s.open[path] = open;
    },
  },
  view: (s, send, { id, diff }: { id: string; diff: string }) => {
    let lines = 0;
    return (
      <Stack gap="md" label="Diff">
        {filesOf(diff).map((file) => {
          const { path } = file;
          lines += file.hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0);
          const open = s.open[path] ?? lines <= MANY;
          return (
            <Surface key={path} label={path} color="surfaceLow" padding="none" radius="md">
              <Stack gap="none">
                <Press label={`${open ? "Fold" : "Open"} ${path}`} variant="ghost" width="fill" a11y={{ role: "button", expanded: open }} onPress={() => send.toggle({ path, open: !open })}>
                  <Stack direction="row" gap="sm" align="center" end={<Count added={file.added} removed={file.removed} />}>
                    <FileName file={file} />
                    <Caret open={open} />
                  </Stack>
                </Press>
                {open && <Divider />}
                {open && <Surface color="surfaceLow" border="none" radius="none" padding={{ x: "none", y: 3 }}><FileCode id={`${id}:${path}`} file={file} /></Surface>}
              </Stack>
            </Surface>
          );
        })}
      </Stack>
    );
  },
});
