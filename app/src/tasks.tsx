// The work that agents pick up. People open it here, and agents open some of it themselves.
import { Banner, Input, Press, Select, Stack, Surface, Text, TextArea, choice, feature, flag, text } from "doomed";
import { Clock } from "./clock";
import { Column, Group, Nothing, Page, Row } from "./components/frame";
import { Face } from "./components/marks";
import { ago, line, taskLook } from "./components/words";
import { Router } from "./router";
import { sync, type TaskStatus } from "./sync";

const GROUPS: { title: string; holds: readonly TaskStatus[] }[] = [
  { title: "In progress", holds: ["working"] },
  { title: "Open", holds: ["open"] },
  { title: "Finished", holds: ["done", "closed"] },
];
const MOST = 50;

export const Tasks = feature("tasks", {
  sync,
  uses: { Router, Clock },
  state: { repo: text(), adding: flag(false), title: text(), body: text(), into: text(), error: text() },
  actions: {
    pickRepo: {
      input: { repo: text() },
      run: (s, { repo }) => {
        s.repo = repo;
      },
    },
    startAdding: {
      run: (s, _, { db }) => {
        s.adding = true;
        s.into = s.repo || s.into || db.repos.all()[0]?.id || "";
      },
    },
    stopAdding: {
      run: (s) => {
        s.adding = false;
      },
    },
    edit: {
      input: { field: choice(["title", "body", "into"] as const), value: text() },
      run: (s, { field, value }) => {
        s[field] = value;
      },
    },
    add: {
      run: (s, _, { uid, mutate, db }) => {
        if (!s.title.trim() || !db.repos.has(s.into)) return;
        mutate.createTask({ id: `task_${uid()}`, repo: s.into, title: s.title.trim(), body: s.body.trim() });
        s.title = "";
        s.body = "";
        s.error = "";
        s.adding = false;
        if (s.repo) s.repo = s.into;
      },
    },
  },
  onRejected: (s, { name, error }) => {
    if (name === "createTask") s.error = error;
  },
  view: (s, a, db, { Router, Clock }) => {
    const repos = db.repos.all().map(({ id }) => ({ value: id, label: id }));
    const tasks = db.tasks
      .all()
      .filter((task) => !s.repo || task.repo === s.repo)
      .toSorted((one, other) => other.updatedAt - one.updatedAt);
    return (
      <Page
        title="Tasks"
        action={
          <Stack direction="row" gap="sm" align="center">
            <Select id="tasks-in" label="In" value={s.repo} options={[{ value: "", label: "All repositories" }, ...repos]} onChange={(repo) => a.pickRepo({ repo })} />
            {!s.adding && <Press label="New task" color="accent" onPress={() => a.startAdding()} />}
          </Stack>
        }
      >
        <Column label="Task list" width={1080}>
          {s.error && <Banner title="That task wasn't saved" message={s.error} color="danger" />}
          {s.adding && (
            <Surface label="New task form" border="strong" radius="lg" shadow="sm">
              <Stack gap="sm">
                <Input label="Title" placeholder="What should be true when it is done?" width="fill" value={s.title} onChange={(value) => a.edit({ field: "title", value })} onSubmit={s.title.trim() && s.into ? () => a.add() : undefined} />
                <TextArea label="Details" placeholder="What an agent needs to know to start" width="fill" rows={4} value={s.body} onChange={(value) => a.edit({ field: "body", value })} />
                <Stack
                  direction="row"
                  align="center"
                  start={<Select id="task-repo" label="Repository" value={s.into} options={repos} onChange={(value) => a.edit({ field: "into", value })} />}
                  end={
                    <Stack direction="row" gap="sm">
                      <Press label="Cancel" variant="ghost" onPress={() => a.stopAdding()} />
                      <Press label="Open task" color="accent" disabled={!s.title.trim() || !s.into} onPress={() => a.add()} />
                    </Stack>
                  }
                />
              </Stack>
            </Surface>
          )}
          {GROUPS.map(({ title, holds }) => {
            const held = tasks.filter(({ status }) => holds.includes(status));
            return (
              held.length > 0 && (
                <Group key={title} title={title} many={held.length}>
                  {held.slice(0, MOST).map((task) => (
                    <Row
                      key={task.id}
                      label={task.title}
                      look={taskLook[task.status]}
                      detail={line(task.repo, ago(Clock.state.now, task.updatedAt))}
                      end={<Face name={task.agent || task.createdBy} />}
                      onPress={() => Router.actions.push({ path: `/tasks/${task.id}` })}
                    />
                  ))}
                  {held.length > MOST && <Text size="sm" color="muted">{`These are the newest ${MOST}.`}</Text>}
                </Group>
              )
            );
          })}
          {tasks.length === 0 && !s.adding && <Nothing title="No tasks yet" detail={repos.length > 0 ? "Open one, and an agent claims it." : "Add a repository to the hub first."} />}
        </Column>
      </Page>
    );
  },
});
