// One task: what it asks for, what came of it, and the conversation with whoever works on it.
import { Banner, Press, Stack, Surface, Text, TextArea, feature, map, matchPath, text } from "doomed";
import { Clock } from "./clock";
import { Column, Fact, Nothing, Page, Rail, Row } from "./components/frame";
import { Mark, Who } from "./components/marks";
import { Prose } from "./components/prose";
import { Timeline } from "./components/timeline";
import { changeLook, taskLook } from "./components/words";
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
    const back = { label: "Tasks", onPress: go("/tasks") };
    const task = db.tasks.get(id);
    if (!task) return <Page title="No such task" back={back}><Column label="Task"><Nothing title="This task isn't here" detail="It may belong to a repository that is no longer here." /></Column></Page>;

    const events = db.events.by("byTask", id).toSorted((one, other) => one.at - other.at);
    const changes = db.changes.by("byTask", id).toSorted((one, other) => other.landedAt - one.landedAt);
    const asking = db.decisions.by("byTask", id).some(({ status }) => status === "open");
    const look = taskLook[task.status];
    const over = task.status === "closed" || task.status === "done";
    return (
      <Page title={task.title} back={back} action={<Press label={over ? "Reopen task" : "Close task"} variant="outline" compact onPress={() => a.toggle({ id })} />}>
        <Stack direction="row" gap="none" height="fill">
          <Column label="Task" width={680}>
            {s.error && <Banner title="That didn't go through" message={s.error} color="danger" />}
            <Stack gap="md">
              <Text size="xl" role="heading">{task.title}</Text>
              {task.body && <Prose>{task.body}</Prose>}
            </Stack>
            {asking && (
              <Surface color="warning" border="none" label="Waiting for you">
                <Stack direction="row" align="center" start={<Text size="sm">This task waits for your answer.</Text>} end={<Press label="Answer in the inbox" color="accent" compact onPress={go("/inbox")} />} />
              </Surface>
            )}
            {changes.length > 0 && (
              <Fact label="Changes">
                <Stack gap="none">
                  {changes.map((change) => (
                    <Row key={change.id} id={`change-${change.id}`} label={change.title} look={changeLook[change.state]} detail={changeLook[change.state].label} onPress={go(`/changes/${change.id}`)} />
                  ))}
                </Stack>
              </Fact>
            )}
            <Fact label="History">
              <Timeline label="Task history" entries={events} now={Clock.state.now} />
            </Fact>
            <Stack gap="sm">
              <TextArea label="Comment" placeholder="Tell the agent something. It reads this with the task." width="fill" rows={3} value={s.drafts[id] ?? ""} onChange={(body) => a.draft({ id, body })} />
              <Stack direction="row">
                <Press label="Add comment" variant="outline" disabled={!(s.drafts[id] ?? "").trim()} onPress={() => a.comment({ id })} />
              </Stack>
            </Stack>
          </Column>
          <Rail>
            <Fact label="Status">
              <Stack direction="row" gap="sm" align="center">
                <Mark look={look} />
                <Text size="sm">{look.label}</Text>
              </Stack>
            </Fact>
            <Fact label="Agent">{task.agent ? <Who name={task.agent} muted={false} /> : <Text size="sm" color="muted">Nobody yet</Text>}</Fact>
            <Fact label="Opened by"><Who name={task.createdBy} muted={false} /></Fact>
            <Fact label="Repository"><Text size="sm">{task.repo}</Text></Fact>
          </Rail>
        </Stack>
      </Page>
    );
  },
});
