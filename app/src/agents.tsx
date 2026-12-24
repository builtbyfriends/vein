// Who has a key, and what each of them is doing.
import { Banner, Press, Stack, Surface, Text, feature, optional, text } from "doomed";
import { Clock } from "./clock";
import { Column, Fact, Nothing, Page, Row } from "./components/frame";
import { Who } from "./components/marks";
import { Plain } from "./components/prose";
import { ago, count, line, taskLook } from "./components/words";
import { Router } from "./router";
import { sync } from "./sync";

export const Agents = feature("agents", {
  sync,
  uses: { Router, Clock },
  state: { revoking: optional(text()), error: text() },
  actions: {
    ask: {
      input: { name: optional(text()) },
      run: (s, { name }) => {
        s.revoking = name;
      },
    },
    revoke: {
      input: { name: text() },
      run: (s, { name }, { mutate }) => {
        mutate.revokeAgent({ name });
        s.revoking = null;
        s.error = "";
      },
    },
  },
  onRejected: (s, { name, error }) => {
    if (name === "revokeAgent") s.error = error;
  },
  view: (s, a, db, { Router, Clock }) => {
    const { now } = Clock.state;
    const agents = db.agents.all().filter(({ revoked }) => !revoked).toSorted((one, other) => other.lastSeenAt - one.lastSeenAt);
    const landed = new Map<string, number>();
    for (const { agent } of db.changes.all()) landed.set(agent, (landed.get(agent) ?? 0) + 1);
    return (
      <Page title="Agents" action={<Text size="sm" color="muted">{count(agents.length, "agent")}</Text>}>
        <Column label="Agents" width={820}>
          {s.error && <Banner title="That didn't go through" message={s.error} color="danger" />}
          <Stack gap="sm" label="Agent list">
            {agents.map((agent) => {
              const task = db.tasks.get(agent.doing);
              return (
                <Surface key={agent.id} label={agent.id} radius="lg">
                  <Stack gap="sm">
                    <Stack direction="row" gap="md">
                      <Stack gap="xs" width="fill">
                        <Who name={agent.id} muted={false} />
                        <Text size="xs" color="muted">{line(!task && "Idle", `${count(landed.get(agent.id) ?? 0, "change")} landed`, agent.lastSeenAt ? `seen ${ago(now, agent.lastSeenAt)}` : "never seen")}</Text>
                      </Stack>
                      {s.revoking !== agent.id && <Press id={`revoke-${agent.id}`} label="Revoke key" variant="ghost" compact onPress={() => a.ask({ name: agent.id })} />}
                    </Stack>
                    {task && <Row label={task.title} look={taskLook[task.status]} detail={task.repo} onPress={() => Router.actions.push({ path: `/tasks/${task.id}` })} />}
                    {s.revoking === agent.id && (
                      <Stack gap="sm">
                        <Text size="sm">{`${agent.id} loses access at once, and its tasks open up again. What it landed stays.`}</Text>
                        <Stack direction="row" gap="sm">
                          <Press label={`Revoke ${agent.id}`} color="danger" onPress={() => a.revoke({ name: agent.id })} />
                          <Press label="Keep" variant="ghost" onPress={() => a.ask({ name: null })} />
                        </Stack>
                      </Stack>
                    )}
                  </Stack>
                </Surface>
              );
            })}
          </Stack>
          {agents.length === 0 && <Nothing title="No agents yet" detail="Each agent gets its own key. It can land changes and ask you things, but it can't answer for you." />}
          <Fact label="To add an agent, run this on the hub's computer. It prints the agent's key once.">
            <Plain label="Command">bun run hub agent add NAME</Plain>
          </Fact>
        </Column>
      </Page>
    );
  },
});
