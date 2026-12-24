// One change: whether it holds, what it changed, and the conversation that it came from.
import { Banner, Collapsible, Press, Stack, Surface, Text, feature, flag, matchPath, text } from "doomed";
import { Clock } from "./clock";
import { Count, Diff } from "./components/diff";
import { Column, Fact, Nothing, Page, Rail } from "./components/frame";
import { Mark, Tag, Who } from "./components/marks";
import { Plain } from "./components/prose";
import { Timeline } from "./components/timeline";
import { ago, changeLook, line, took } from "./components/words";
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
    const back = { label: "Changes", onPress: go("/changes") };
    const change = db.changes.get(id);
    if (!change) return <Page title="No such change" back={back}><Column label="Change"><Nothing title="This change isn't here" detail="It may belong to a repository that is no longer here." /></Column></Page>;

    const { now } = Clock.state;
    const look = changeLook[change.state];
    const canAct = !db.repos.get(change.repo)?.readOnly;
    const checks = db.checks.by("byChange", id).toSorted((one, other) => one.order - other.order);
    const failed = checks.findLast(({ exitCode, log }) => exitCode !== 0 && log);
    const task = db.tasks.get(change.taskId);
    // Most of these repeat the title, which is at the top here.
    const events = db.events
      .by("byChange", id)
      .toSorted((one, other) => one.at - other.at)
      .map((event) => ({ ...event, body: event.body === change.title ? "" : event.body }));
    return (
      <Page
        title={change.title}
        back={back}
        action={
          <Stack direction="row" gap="sm">
            {canAct && change.state === "waiting" && <Press label="Drop it" variant="outline" compact onPress={() => a.unpark({ id, drop: true })} />}
            {canAct && change.state === "waiting" && <Press label="Send back to be fixed" color="accent" compact onPress={() => a.unpark({ id, drop: false })} />}
            {canAct && change.state === "needs_hil" && <Press label="Answer in the inbox" color="accent" compact onPress={go("/")} />}
          </Stack>
        }
      >
        <Stack direction="row" gap="none" height="fill">
          <Column label="Change" width={820}>
            {s.error && <Banner title="That didn't go through" message={s.error} color="danger" />}
            <Stack gap="md">
              <Stack direction="row" gap="md" align="center">
                <Tag label={look.label} tone={look.tone} />
                <Who name={change.agent} />
                <Text color="muted">{line(change.repo, ago(now, change.landedAt))}</Text>
              </Stack>
              <Text size="xl" role="heading">{change.title}</Text>
              <Text color="muted">{canAct || change.state !== "needs_hil" ? look.detail : "Agents couldn't fix it. Settle it on its own vein-server."}</Text>
            </Stack>
            {failed && change.state !== "verified" && (
              <Fact label={`${failed.name} failed`}>
                <Plain label={`${failed.name} output`}>{failed.log.trim()}</Plain>
              </Fact>
            )}
            <Fact label="What changed">{change.diff ? <Diff text={change.diff} /> : <Text color="muted">The hub has no diff for this change.</Text>}</Fact>
            {change.transcript && (
              <Collapsible id={`talk-${id}`} label="The conversation behind it">
                <Plain label="Conversation">{change.transcript}</Plain>
              </Collapsible>
            )}
            {events.length > 0 && (
              <Fact label="History">
                <Timeline label="Change history" entries={events} now={now} />
              </Fact>
            )}
          </Column>
          <Rail>
            <Fact label="Checks">
              {checks.map((check) => (
                <Stack key={check.id} direction="row" gap="sm" label={`${check.name} check`}>
                  <Mark look={check.exitCode === 0 ? { label: "Passed", tone: "success", shape: "done" } : { label: "Failed", tone: "danger", shape: "off" }} />
                  <Stack gap="none" width="fill">
                    <Text>{check.name}</Text>
                    <Text size="sm" color="muted">{line(check.central ? "Vein" : "Agent", took(check.durationMs))}</Text>
                  </Stack>
                </Stack>
              ))}
              {checks.length === 0 && <Text color="muted">None have run yet</Text>}
            </Fact>
            {change.attempts > 0 && <Fact label="Automatic fixes"><Text>{`${change.attempts} of ${change.maxAttempts} used`}</Text></Fact>}
            {task && (
              <Fact label="Task">
                <Press label={task.title} variant="outline" compact width="fill" onPress={go(`/tasks/${task.id}`)}><Text maxLines={2}>{task.title}</Text></Press>
              </Fact>
            )}
            <Fact label="Size"><Count added={change.added} removed={change.removed} /></Fact>
            <Fact label="Commit"><Text mono size="sm">{change.commitSha.slice(0, 10)}</Text></Fact>
            {change.irreversible && (
              <Surface color="warning" border="none" padding="sm"><Text size="sm">This change can't be undone.</Text></Surface>
            )}
          </Rail>
        </Stack>
      </Page>
    );
  },
});
