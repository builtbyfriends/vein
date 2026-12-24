// Everything that waits for a person, oldest first, with the one that they are on beside it.
import { Banner, Press, Scroll, Stack, Surface, Text, feature, map, number, text } from "doomed";
import { Clock } from "./clock";
import { DecisionDetail } from "./components/decision";
import { Column, Group, Nothing, Page } from "./components/frame";
import { Mark } from "./components/marks";
import { Timeline } from "./components/timeline";
import { ago, count, kindLook, line } from "./components/words";
import { Router } from "./router";
import { sync } from "./sync";

const LATEST = 12;

export const Inbox = feature("inbox", {
  sync,
  uses: { Router, Clock },
  state: { notes: map(text()), picked: text(), error: text() },
  actions: {
    pick: {
      input: { id: text() },
      run: (s, { id }) => {
        s.picked = id;
      },
    },
    note: {
      input: { id: text(), note: text() },
      run: (s, { id, note }) => {
        s.notes[id] = note;
      },
    },
    answer: {
      input: { id: text(), choice: number() },
      run: (s, { id, choice }, { db, mutate }) => {
        const decision = db.decisions.get(id);
        const note = (s.notes[id] ?? "").trim();
        if (decision?.status !== "open" || (!decision.options[choice] && (decision.kind !== "question" || !note))) return;
        mutate.answer({ decisionId: id, choice, note });
        delete s.notes[id];
        s.error = "";
        // The next one that waits comes up by itself.
        s.picked = "";
      },
    },
  },
  onRejected: (s, { name, error }) => {
    if (name === "answer") s.error = error;
  },
  view: (s, a, db, { Router, Clock }) => {
    const { now } = Clock.state;
    const open = db.decisions.by("byStatus", "open").toSorted((one, other) => one.askedAt - other.askedAt);
    const answered = db.decisions.by("byStatus", "answered").toSorted((one, other) => other.answeredAt - one.answeredAt).slice(0, LATEST);
    const shown = [...open, ...answered].find(({ id }) => id === s.picked) ?? open[0];
    const change = shown && db.changes.get(shown.changeId);
    const go = (path: string) => () => Router.actions.push({ path });
    const about = change ? { label: "Open the change", onPress: go(`/changes/${change.id}`) } : shown?.taskId ? { label: "Open the task", onPress: go(`/tasks/${shown.taskId}`) } : undefined;
    const latest = db.events.all().toSorted((one, other) => other.at - one.at).slice(0, LATEST);

    const item = (decision: (typeof open)[number], at: number) => (
      <Press key={decision.id} label={decision.question} variant="ghost" compact width="fill" selected={decision.id === shown?.id} onPress={() => a.pick({ id: decision.id })}>
        <Stack direction="row" gap="sm">
          <Mark look={decision.status === "open" ? kindLook[decision.kind] : { label: "Answered", tone: "success", shape: "done" }} />
          <Stack gap="xs" width="fill">
            <Text size="sm" maxLines={2} color={decision.status === "open" ? undefined : "muted"}>{decision.question}</Text>
            <Text size="xs" color="muted" truncate>{decision.status === "open" ? line(decision.agent || "Vein", decision.repo) : decision.answer}</Text>
          </Stack>
          <Text size="xs" color="muted">{ago(now, at)}</Text>
        </Stack>
      </Press>
    );

    return (
      <Page title="Inbox" action={<Text size="sm" color="muted">{open.length > 0 ? `${count(open.length, "decision")} for you` : "Nothing needs you"}</Text>}>
        <Stack direction="row" gap="none" height="fill">
          <Surface label="Decisions" color="surface" width="sidebar" height="fill" padding="sm" radius="none" border="none">
            <Scroll label="Decision list" height="fill">
              <Stack gap="md">
                {open.length > 0 && <Group title="Waiting for you" many={open.length}>{open.map((decision) => item(decision, decision.askedAt))}</Group>}
                {answered.length > 0 && <Group title="Answered" many={answered.length}>{answered.map((decision) => item(decision, decision.answeredAt))}</Group>}
                {open.length + answered.length === 0 && <Text size="sm" color="muted">Questions from agents come here.</Text>}
              </Stack>
            </Scroll>
          </Surface>
          <Column label="Decision" width={640}>
            {s.error && <Banner title="That answer didn't go through" message={s.error} color="danger" />}
            {shown ? (
              <DecisionDetail
                decision={shown}
                now={now}
                note={s.notes[shown.id] ?? ""}
                diff={change?.diff ?? shown.diff}
                about={about}
                onNote={(note) => a.note({ id: shown.id, note })}
                onAnswer={(choice) => a.answer({ id: shown.id, choice })}
              />
            ) : (
              <Stack gap="lg">
                <Nothing title="You're all caught up" detail="Agents carry on by themselves, and ask here when a choice is yours." />
                <Timeline label="Latest activity" entries={latest} now={now} />
              </Stack>
            )}
          </Column>
        </Stack>
      </Page>
    );
  },
});
