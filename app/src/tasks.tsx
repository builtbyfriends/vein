// The work that agents pick up. People open it here, and agents open some of it themselves.
import { Banner, Choice, Input, Press, Select, Stack, Surface, Text, TextArea, choice, feature, flag, text } from "doomed";
import { Clock } from "./clock";
import { Nothing, Page, Row } from "./components/page";
import { ago, line, taskLook } from "./components/words";
import { Router } from "./router";
import { sync } from "./sync";

const SHOWN = ["Open", "In progress", "Finished"] as const;

export const Tasks = feature("tasks", {
  sync,
  uses: { Router, Clock },
  state: { shown: choice(SHOWN, "Open"), repo: text(), adding: flag(false), title: text(), body: text(), into: text(), error: text() },
  actions: {
    show: {
      input: { shown: choice(SHOWN) },
      run: (s, { shown }) => {
        s.shown = shown;
      },
    },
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
        s.shown = "Open";
        if (s.repo) s.repo = s.into;
      },
    },
  },
  onRejected: (s, { name, error }) => {
    if (name === "createTask") s.error = error;
  },
  view: (s, a, db, { Router, Clock }) => {
    const repos = db.repos.all().map(({ id }) => ({ value: id, label: id }));
    const fits = (status: string) => (s.shown === "Open" ? status === "open" : s.shown === "In progress" ? status === "working" : status === "done" || status === "closed");
    const tasks = db.tasks
      .all()
      .filter((task) => fits(task.status) && (!s.repo || task.repo === s.repo))
      .toSorted((one, other) => other.updatedAt - one.updatedAt);
    return (
      <Page title="Tasks" detail="Agents claim open tasks and land the work." action={!s.adding && <Press label="New task" color="accent" onPress={() => a.startAdding()} />}>
        {s.error && <Banner title="That task wasn't saved" message={s.error} color="danger" />}
        {s.adding && (
          <Surface label="New task form" border="strong">
            <Stack gap="md">
              <Input label="Title" placeholder="What should be true when it is done?" width="fill" value={s.title} onChange={(value) => a.edit({ field: "title", value })} onSubmit={() => a.add()} />
              <TextArea label="Details" placeholder="What an agent needs to know to start" width="fill" rows={4} value={s.body} onChange={(value) => a.edit({ field: "body", value })} />
              <Select id="task-repo" label="Repository" value={s.into} options={repos} onChange={(value) => a.edit({ field: "into", value })} />
              <Stack direction="row" gap="sm">
                <Press label="Open task" color="accent" disabled={!s.title.trim() || !s.into} onPress={() => a.add()} />
                <Press label="Cancel" variant="ghost" onPress={() => a.stopAdding()} />
              </Stack>
            </Stack>
          </Surface>
        )}
        <Stack direction="row" gap="md" align="center">
          <Choice label="Show" value={s.shown} options={[...SHOWN]} onChange={(shown) => a.show({ shown: shown as (typeof SHOWN)[number] })} />
          <Select id="tasks-in" label="In" value={s.repo} options={[{ value: "", label: "All repositories" }, ...repos]} onChange={(repo) => a.pickRepo({ repo })} />
        </Stack>
        <Stack divided gap="none" label="Task list">
          {tasks.map((task) => (
            <Row
              key={task.id}
              label={task.title}
              title={task.title}
              detail={line(task.repo, task.agent && `with ${task.agent}`, `from ${task.createdBy}`, ago(Clock.state.now, task.updatedAt))}
              badge={taskLook[task.status]}
              onPress={() => Router.actions.push({ path: `/tasks/${task.id}` })}
            />
          ))}
        </Stack>
        {tasks.length === 0 && <Nothing>{s.shown === "Open" ? "No open tasks." : s.shown === "In progress" ? "No agent has a task now." : "Nothing is finished yet."}</Nothing>}
        {repos.length === 0 && <Text color="muted">Add a repository to hub.json first.</Text>}
      </Page>
    );
  },
});
