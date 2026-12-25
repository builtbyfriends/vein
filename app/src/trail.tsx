// The narrow timeline beside a change or a task, with the line of it in full color.
import { Press, Scroll, Stack, Text, feature, matchPath } from "doomed";
import { Clock } from "./clock";
import { NARROW_ROW, NarrowLog } from "./components/log";
import { FIRST, historyOf } from "./lanes";
import { openChange, Review } from "./review";
import { Router } from "./router";
import { sync } from "./sync";

export const Trail = feature("trail", {
  sync,
  uses: { Router, Review, Clock },
  state: {},
  actions: {},
  view: (_s, _a, db, { Router, Review, Clock }) => {
    const { path } = Router.state;
    const change = db.changes.get(openChange(path)?.id ?? "");
    const task = db.tasks.get(matchPath("/tasks/:id", path)?.params.id ?? "");
    const repo = (change ?? task)?.repo;
    if (!repo) return null;
    const here = change ? `/changes/${change.id}` : `/tasks/${task!.id}`;
    const history = historyOf(db, repo, Clock.state.now, FIRST);
    // The work on a task shows under its change.
    const aim = history.rows.find((row) => row.lane && (row.path === here || (task && db.changes.get(row.lane.id)?.taskId === task.id)))?.lane?.id;
    const at = history.rows.findIndex((row) => row.path === here);
    const names = Review.state.side;
    const go = (to: string) => Router.actions.push({ path: to });
    return (
      <Stack label="Trail" gap="xs" width="fill" maxWidth={names ? 248 : 100} height="fill">
        {names && (
          <Stack direction="row" minHeight={34} align="center">
            <Press label={`All of ${repo}`} variant="ghost" compact onPress={() => { Review.actions.pickRepo({ repo }); go("/"); }}><Text size="sm" weight="medium" truncate>{repo}</Text></Press>
          </Stack>
        )}
        <Scroll label="Branches" height="fill" scrollTop={Math.max(0, (at - 6) * NARROW_ROW)}>
          <NarrowLog history={history} aim={aim} here={here} names={names} onOpen={go} />
        </Scroll>
      </Stack>
    );
  },
});
