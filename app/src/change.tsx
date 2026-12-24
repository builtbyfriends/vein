// One change: whether it holds, what it changed, and the conversation that it came from.
import { Banner, Collapsible, Press, Section, Stack, Surface, Text, feature, flag, matchPath, text } from "doomed";
import { Clock } from "./clock";
import { Diff } from "./components/diff";
import { Plain } from "./components/log";
import { Nothing, Page } from "./components/page";
import { Tag } from "./components/tag";
import { Timeline } from "./components/timeline";
import { ago, changeLook, count, line, took } from "./components/words";
import { Router } from "./router";
import { sync } from "./sync";

export const Change = feature("change", {
  sync,
  uses: { Router, Clock },
  state: { error: text() },
  actions: {
    unpark: {
      input: { id: text(), drop: flag() },
      run: (s, { id, drop }, { mutate }) => {
        s.error = "";
        mutate.unpark({ changeId: id, drop });
      },
    },
  },
  onRejected: (s, { name, error }) => {
    if (name === "unpark") s.error = error;
  },
  view: (s, a, db, { Router, Clock }) => {
    const id = matchPath("/changes/:id", Router.state.path)?.params.id ?? "";
    const go = (path: string) => () => Router.actions.push({ path });
    const back = { label: "changes", onPress: go("/changes") };
    const change = db.changes.get(id);
    if (!change) return <Page title="No such change" detail="It may belong to a repository that is no longer here." back={back} />;

    const { now } = Clock.state;
    const look = changeLook[change.state];
    const checks = db.checks.by("byChange", id).toSorted((one, other) => one.order - other.order);
    // Most of these repeat the title, which is at the top here.
    const events = db.events
      .by("byChange", id)
      .toSorted((one, other) => one.at - other.at)
      .map((event) => ({ ...event, body: event.body === change.title ? "" : event.body }));
    const task = db.tasks.get(change.taskId);
    return (
      <Page
        wide
        title={change.title}
        detail={line(change.agent, change.repo, change.commitSha.slice(0, 10), ago(now, change.landedAt))}
        back={back}
        action={<Tag label={look.label} color={look.color} />}
      >
        {s.error && <Banner title="That didn't go through" message={s.error} color="danger" />}
        <Stack gap="sm">
          <Text>{look.detail}</Text>
          {change.irreversible && <Text color="warning">This change can't be undone.</Text>}
          {change.attempts > 0 && <Text color="muted">{`${change.attempts} of ${change.maxAttempts} automatic fixes used`}</Text>}
          <Stack direction="row" gap="sm">
            {change.state === "needs_hil" && <Press label="Answer in the inbox" color="accent" onPress={go("/")} />}
            {change.state === "waiting" && <Press label="Send back to be fixed" color="accent" onPress={() => a.unpark({ id, drop: false })} />}
            {change.state === "waiting" && <Press label="Drop it" variant="outline" onPress={() => a.unpark({ id, drop: true })} />}
            {task && <Press label="See the task" variant="outline" onPress={go(`/tasks/${task.id}`)} />}
          </Stack>
        </Stack>
        <Section title="Checks">
          <Stack gap="sm" label="Check list">
            {checks.map((check) => (
              <Surface key={check.id} label={`${check.name} check`} padding="sm">
                <Stack gap="sm">
                  <Stack
                    direction="row"
                    align="center"
                    start={
                      <Stack gap="xs">
                        <Text>{check.name}</Text>
                        <Text size="sm" color="muted">{line(check.central ? "run by Vein" : "run by the agent", took(check.durationMs))}</Text>
                      </Stack>
                    }
                    end={<Tag label={check.exitCode === 0 ? "Passed" : "Failed"} color={check.exitCode === 0 ? "success" : "danger"} />}
                  />
                  {check.exitCode !== 0 && check.log && <Plain label={`${check.name} output`}>{check.log}</Plain>}
                </Stack>
              </Surface>
            ))}
          </Stack>
          {checks.length === 0 && <Nothing>No checks have run yet.</Nothing>}
        </Section>
        <Section title="What changed" subtitle={`${count(change.files, "file")}, +${change.added} −${change.removed}`}>
          {change.diff ? <Diff text={change.diff} /> : <Nothing>The hub has no diff for this change.</Nothing>}
        </Section>
        {change.transcript && (
          <Collapsible id={`talk-${id}`} label="The conversation behind it">
            <Plain label="Conversation">{change.transcript}</Plain>
          </Collapsible>
        )}
        {events.length > 0 && (
          <Section title="History">
            <Timeline label="Change history" entries={events} now={now} />
          </Section>
        )}
      </Page>
    );
  },
});
