// Everything that waits for a person, oldest first, and then what agents did lately.
import { Banner, Section, Stack, feature, map, number, text } from "doomed";
import { Clock } from "./clock";
import { DecisionCard } from "./components/decision";
import { Nothing, Page } from "./components/page";
import { Timeline } from "./components/timeline";
import { count } from "./components/words";
import { Router } from "./router";
import { sync } from "./sync";

const LATEST = 12;

export const Inbox = feature("inbox", {
  sync,
  uses: { Router, Clock },
  state: { notes: map(text()), error: text() },
  actions: {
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
      },
    },
  },
  onRejected: (s, { name, error }) => {
    if (name === "answer") s.error = error;
  },
  view: (s, a, db, { Router, Clock }) => {
    const { now } = Clock.state;
    const open = db.decisions.by("byStatus", "open").toSorted((one, other) => one.askedAt - other.askedAt);
    const latest = db.events.all().toSorted((one, other) => other.at - one.at).slice(0, LATEST);
    const go = (path: string) => () => Router.actions.push({ path });
    return (
      <Page title="Inbox" detail={open.length > 0 ? `${count(open.length, "decision")} for you` : "Nothing needs you. Agents carry on by themselves."}>
        {s.error && <Banner title="That answer didn't go through" message={s.error} color="danger" />}
        {open.length > 0 && (
          <Stack gap="md" label="Decisions">
            {open.map((decision) => {
              const about = decision.changeId
                ? { label: "See the change", onPress: go(`/changes/${decision.changeId}`) }
                : decision.taskId
                  ? { label: "See the task", onPress: go(`/tasks/${decision.taskId}`) }
                  : undefined;
              return (
                <DecisionCard
                  key={decision.id}
                  decision={decision}
                  now={now}
                  note={s.notes[decision.id] ?? ""}
                  about={about}
                  onNote={(note) => a.note({ id: decision.id, note })}
                  onAnswer={(choice) => a.answer({ id: decision.id, choice })}
                />
              );
            })}
          </Stack>
        )}
        <Section title="Latest">
          {latest.length > 0 ? <Timeline label="Latest activity" entries={latest} now={now} short /> : <Nothing>Nothing has happened yet.</Nothing>}
        </Section>
      </Page>
    );
  },
});
