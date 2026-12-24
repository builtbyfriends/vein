// What agents landed, across all repositories.
import { Choice, Select, Stack, choice, feature, text } from "doomed";
import { Clock } from "./clock";
import { Nothing, Page, Row } from "./components/page";
import { ago, changeLook, line } from "./components/words";
import { Router } from "./router";
import { sync, type ChangeState } from "./sync";

const SHOWN = ["All", "In trouble", "Parked"] as const;
const TROUBLE: readonly ChangeState[] = ["quarantined", "fixing", "fix_forward", "needs_hil"];
const MOST = 100;

export const Changes = feature("changes", {
  sync,
  uses: { Router, Clock },
  state: { shown: choice(SHOWN, "All"), repo: text() },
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
  },
  view: (s, a, db, { Router, Clock }) => {
    const repos = db.repos.all().map(({ id }) => ({ value: id, label: id }));
    const fits = (state: ChangeState) => s.shown === "All" || (s.shown === "Parked" ? state === "waiting" : TROUBLE.includes(state));
    const changes = db.changes
      .all()
      .filter((change) => fits(change.state) && (!s.repo || change.repo === s.repo))
      .toSorted((one, other) => other.landedAt - one.landedAt);
    return (
      <Page title="Changes" detail="Every change goes straight to trunk. Vein takes out the ones that break it.">
        <Stack direction="row" gap="md" align="center">
          <Choice label="Show" value={s.shown} options={[...SHOWN]} onChange={(shown) => a.show({ shown: shown as (typeof SHOWN)[number] })} />
          <Select id="changes-in" label="In" value={s.repo} options={[{ value: "", label: "All repositories" }, ...repos]} onChange={(repo) => a.pickRepo({ repo })} />
        </Stack>
        <Stack divided gap="none" label="Change list">
          {changes.slice(0, MOST).map((change) => (
            <Row
              key={change.id}
              label={change.title}
              title={change.title}
              detail={line(change.agent, change.repo, `+${change.added} −${change.removed}`, ago(Clock.state.now, change.landedAt))}
              badge={changeLook[change.state]}
              onPress={() => Router.actions.push({ path: `/changes/${change.id}` })}
            />
          ))}
        </Stack>
        {changes.length === 0 && <Nothing>{s.shown === "All" ? "Nothing has landed yet." : s.shown === "Parked" ? "Nothing is parked." : "Nothing is in trouble."}</Nothing>}
        {changes.length > MOST && <Nothing>{`These are the newest ${MOST}. Pick a repository to see fewer.`}</Nothing>}
      </Page>
    );
  },
});
