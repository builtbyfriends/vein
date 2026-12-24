// One task: what it asks for, what came of it, and the conversation with whoever works on it.
import { Banner, Press, Section, Stack, Text, TextArea, feature, map, matchPath, text } from "doomed";
import { Clock } from "./clock";
import { Nothing, Page, Row } from "./components/page";
import { Tag } from "./components/tag";
import { Timeline } from "./components/timeline";
import { ago, changeLook, line, taskLook } from "./components/words";
import { Router } from "./router";
import { sync } from "./sync";

export const Task = feature("task", {
  sync,
  uses: { Router, Clock },
  state: { drafts: map(text()), error: text() },
  actions: {
    draft: {
      input: { id: text(), body: text() },
      run: (s, { id, body }) => {
        s.drafts[id] = body;
      },
    },
    comment: {
      input: { id: text() },
      run: (s, { id }, { uid, mutate }) => {
        const body = (s.drafts[id] ?? "").trim();
        if (!body) return;
        mutate.comment({ id: `note_${uid()}`, taskId: id, body });
        delete s.drafts[id];
        s.error = "";
      },
    },
    toggle: {
      input: { id: text() },
      run: (_s, { id }, { db, mutate }) => {
        const status = db.tasks.get(id)?.status;
        if (status) mutate.setTaskOpen({ taskId: id, open: status === "closed" || status === "done" });
      },
    },
  },
  onRejected: (s, { name, error }) => {
    if (name === "comment" || name === "setTaskOpen") s.error = error;
  },
  view: (s, a, db, { Router, Clock }) => {
    const id = matchPath("/tasks/:id", Router.state.path)?.params.id ?? "";
    const go = (path: string) => () => Router.actions.push({ path });
    const back = { label: "tasks", onPress: go("/tasks") };
    const task = db.tasks.get(id);
    if (!task) return <Page title="No such task" detail="It may belong to a repository that is no longer here." back={back} />;

    const { now } = Clock.state;
    const events = db.events.by("byTask", id).toSorted((one, other) => one.at - other.at);
    const changes = db.changes.by("byTask", id).toSorted((one, other) => other.landedAt - one.landedAt);
    const asking = db.decisions.by("byTask", id).some(({ status }) => status === "open");
    const look = taskLook[task.status];
    const over = task.status === "closed" || task.status === "done";
    return (
      <Page
        title={task.title}
        detail={line(task.repo, task.agent && `with ${task.agent}`, `opened by ${task.createdBy}`, ago(now, task.createdAt))}
        back={back}
        action={<Tag label={look.label} color={look.color} />}
      >
        {s.error && <Banner title="That didn't go through" message={s.error} color="danger" />}
        {asking && (
          <Stack direction="row" align="center" gap="md">
            <Text color="warning">This task waits for your answer.</Text>
            <Press label="Answer in the inbox" color="accent" onPress={go("/")} />
          </Stack>
        )}
        {task.body && <Text>{task.body}</Text>}
        <Section title="Changes">
          <Stack divided gap="none" label="Changes for this task">
            {changes.map((change) => (
              <Row key={change.id} label={change.title} title={change.title} detail={line(change.agent, ago(now, change.landedAt))} badge={changeLook[change.state]} onPress={go(`/changes/${change.id}`)} />
            ))}
          </Stack>
          {changes.length === 0 && <Nothing>Nothing has landed for this task yet.</Nothing>}
        </Section>
        <Section title="History">
          <Timeline label="Task history" entries={events} now={now} />
        </Section>
        <Stack gap="sm">
          <TextArea label="Comment" placeholder="Tell the agent something. It reads this with the task." width="fill" rows={3} value={s.drafts[id] ?? ""} onChange={(body) => a.draft({ id, body })} />
          <Stack direction="row" gap="sm">
            <Press label="Add comment" variant="outline" disabled={!(s.drafts[id] ?? "").trim()} onPress={() => a.comment({ id })} />
            <Press label={over ? "Reopen task" : "Close task"} variant="ghost" onPress={() => a.toggle({ id })} />
          </Stack>
        </Stack>
      </Page>
    );
  },
});
