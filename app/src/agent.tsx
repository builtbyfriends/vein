// Talking with agents about a change as a whole. They read it with the change, and answer in the same place.
import { Icon, Input, Press, Scroll, Stack, Surface, Text, feature } from "doomed";
import { Clock } from "./clock";
import { Face, Room } from "./components/bits";
import { Words } from "./components/prose";
import { ago } from "./components/words";
import { openChange, Review } from "./review";
import { Router } from "./router";
import { sync } from "./sync";

export const Talk = feature("talk", {
  sync,
  uses: { Router, Review, Clock },
  state: {},
  actions: {},
  view: (_s, _a, db, { Router, Review, Clock }) => {
    const id = openChange(Router.state.path)?.id ?? "";
    const change = db.changes.get(id);
    if (!change) return null;
    const draft = `talk:${id}`;
    const value = Review.state.drafts[draft] ?? "";
    const send = () => Review.actions.note({ changeId: id, draft, path: "", line: 0, findingId: "" });
    const notes = db.notes.by("byChange", id).filter(({ path, findingId }) => !path && !findingId).toSorted((one, other) => one.at - other.at);
    return (
      <Stack width="fill" maxWidth={396} height="fill" direction="row" gap="none">
        <Surface label="Agent chat" color="surfaceLow" radius="md" padding="none" width="fill" height="fill">
          <Stack gap="none" height="fill">
            <Stack direction="row" gap="none" align="center">
              <Room width={14} height={43} />
              <Icon name="comment" color="muted" />
              <Room width={8} />
              <Text size="sm" weight="medium" truncate>{notes.length > 0 ? "Chat" : "New chat"}</Text>
            </Stack>
            <Room height={1} />
            <Scroll label="Messages" height="fill" stickToBottom>
              <Surface color="surfaceLow" border="none" radius="none" padding="md">
                <Stack gap="md">
                  {notes.map((note) => (
                    <Stack key={note.id} gap="xs">
                      <Stack direction="row" gap="sm" align="center">
                        <Face name={note.by} person={!db.agents.has(note.by)} />
                        <Text size="sm" weight="medium" truncate>{note.by}</Text>
                        <Text size="sm" color="muted" truncate>{ago(Clock.state.now, note.at)}</Text>
                      </Stack>
                      <Words size="sm">{note.text}</Words>
                    </Stack>
                  ))}
                  {notes.length === 0 && <Text size="sm" color="muted">{`${change.agent || "An agent"} reads what you write here with the change, and answers here.`}</Text>}
                </Stack>
              </Surface>
            </Scroll>
            <Surface color="surfaceLow" border="none" radius="md" padding="sm">
              <Stack direction="row" gap="none"><Surface color="surfaceHigh" border="strong" radius="full" padding="xs" width="fill">
                <Stack direction="row" gap="xs" align="center" width="fill">
                  <Input label="Ask the agent" placeholder={`Ask ${change.agent || "the agent"}`} variant="plain" width="fill" value={value} onChange={(text) => Review.actions.draft({ id: draft, text })} onSubmit={send} />
                  <Stack><Press label="Ask" compact radius="full" disabled={!value.trim()} onPress={send}><Icon name="up" /></Press></Stack>
                </Stack>
              </Surface></Stack>
            </Surface>
          </Stack>
        </Surface>
        <Room width={8} />
      </Stack>
    );
  },
});
