// The main screen: what waits for a person, and everything that happened in one repository, as lines that leave trunk
// and come back to it.
import { Canvas, Icon, Menu, Press, Scroll, Stack, Surface, Text, feature, number } from "doomed";
import { Clock } from "./clock";
import { Nothing } from "./components/frame";
import { laneColor } from "./components/lines";
import { FullLog } from "./components/log";
import { FIRST, historyOf, latestRepo } from "./lanes";
import { repoItems } from "./menus";
import { Review } from "./review";
import { Router } from "./router";
import { sync } from "./sync";

export const Home = feature("home", {
  sync,
  uses: { Router, Review, Clock },
  state: { most: number(FIRST) },
  actions: {
    showOlder: {
      run: (s) => {
        s.most += FIRST;
      },
    },
  },
  view: (s, a, db, { Router, Review, Clock }) => {
    const { now } = Clock.state;
    const repo = db.repos.get(Review.state.repo) ?? db.repos.get(latestRepo(db));
    if (!repo) return <Surface border="none" padding="lg"><Nothing title="No repositories yet" detail="Add one to the hub's settings, and its history shows up here." /></Surface>;
    const history = historyOf(db, repo.id, now, s.most);
    const waiting = history.rows.filter(({ kind }) => kind === "waiting").length;
    const { working, older } = history;
    return (
      <Stack height="fill" gap="none" label="Home">
        <Stack direction="row" gap="sm" align="center" spread minHeight={48} padding={{ x: "md", y: "none" }}>
          <Menu
            id="menu-repos"
            label="Repositories"
            triggerLabel={`Repository: ${repo.id}`}
            items={repoItems(db, Review, repo.id)}
            trigger={<Stack direction="row" gap="sm" align="center"><Icon name="folder" color="muted" /><Text weight="medium" role="heading" truncate>{repo.id}</Text><Icon name="chevronDown" size={12} color="muted" /></Stack>}
          />
          <Stack direction="row" gap="sm" align="center" label="Working now">
            {working.length > 0 && <Canvas plain label="" width={working.length * 12} height={10} shapes={working.map(({ color }, index) => ({ circle: true, x: 5 + index * 12, y: 5, radius: 4, color: laneColor(color) }))} />}
            <Text size="sm" color="muted" truncate>{working.length > 0 ? `${working.length} working now` : "Nobody works on it now"}</Text>
          </Stack>
        </Stack>
        <Scroll label="History" height="fill">
          <Stack gap="none" align="center" padding={{ x: "md", bottom: "xl" }}>
            <Stack gap="none" width="fill" maxWidth={920}>
              <Stack direction="row" gap="md" align="center" minHeight={36} padding={{ left: 50 }}>
                <Surface color="control" border="none" radius="sm" padding={{ x: 6, y: 2 }}><Text size="xs" weight="medium" truncate>{repo.trunk || "main"}</Text></Surface>
                <Text size="sm" color="muted" truncate>{waiting > 0 ? `Waiting for you ${waiting}` : "Nothing waits for you"}</Text>
              </Stack>
              <FullLog history={history} now={now} trunk={repo.trunk || "main"} onOpen={(path) => Router.actions.push({ path })} />
              {older > 0 && <Stack align="center" padding="md"><Press label={`Show older (${older})`} variant="outline" compact onPress={() => a.showOlder()} /></Stack>}
            </Stack>
          </Stack>
        </Scroll>
      </Stack>
    );
  },
});
