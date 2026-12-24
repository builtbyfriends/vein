// What agents landed, across all repositories.
import { Select, Stack, Text, feature, text } from "doomed";
import { Clock } from "./clock";
import { Count } from "./components/diff";
import { Column, Group, Nothing, Page, Row } from "./components/frame";
import { Face } from "./components/marks";
import { ago, changeLook, line } from "./components/words";
import { Router } from "./router";
import { sync, type ChangeState } from "./sync";

const GROUPS: { title: string; holds: readonly ChangeState[] }[] = [
  { title: "In trouble", holds: ["needs_hil", "fix_forward", "quarantined", "fixing"] },
  { title: "Checking", holds: ["admitted", "re_queued"] },
  { title: "Parked", holds: ["waiting"] },
  { title: "Settled", holds: ["verified", "abandoned", "rejected"] },
];
const MOST = 100;

export const Changes = feature("changes", {
  sync,
  uses: { Router, Clock },
  state: { repo: text() },
  actions: {
    pickRepo: {
      input: { repo: text() },
      run: (s, { repo }) => {
        s.repo = repo;
      },
    },
  },
  view: (s, a, db, { Router, Clock }) => {
    const repos = db.repos.all().map(({ id }) => ({ value: id, label: id }));
    const changes = db.changes
      .all()
      .filter((change) => !s.repo || change.repo === s.repo)
      .toSorted((one, other) => other.landedAt - one.landedAt);
    return (
      <Page title="Changes" action={<Select id="changes-in" label="In" value={s.repo} options={[{ value: "", label: "All repositories" }, ...repos]} onChange={(repo) => a.pickRepo({ repo })} />}>
        <Column label="Change list" width={1080}>
          {GROUPS.map(({ title, holds }) => {
            const held = changes.filter(({ state }) => holds.includes(state));
            return (
              held.length > 0 && (
                <Group key={title} title={title} many={held.length}>
                  {held.slice(0, MOST).map((change) => (
                    <Row
                      key={change.id}
                      label={change.title}
                      look={changeLook[change.state]}
                      detail={line(changeLook[change.state].label, change.repo, ago(Clock.state.now, change.landedAt))}
                      end={
                        <Stack direction="row" gap="sm">
                          <Count added={change.added} removed={change.removed} />
                          <Face name={change.agent} />
                        </Stack>
                      }
                      onPress={() => Router.actions.push({ path: `/changes/${change.id}` })}
                    />
                  ))}
                  {held.length > MOST && <Text color="muted">{`These are the newest ${MOST}. Pick a repository to see fewer.`}</Text>}
                </Group>
              )
            );
          })}
          {changes.length === 0 && <Nothing title="Nothing has landed yet" detail="Changes go straight to trunk, and Vein takes out the ones that break it." />}
        </Column>
      </Page>
    );
  },
});
