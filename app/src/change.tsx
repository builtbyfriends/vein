// The frame of a change: where it is, its three pages, and what someone can do with it.
import { Banner, Icon, Press, Stack, Text, feature } from "doomed";
import { Talk } from "./agent";
import { Count, Pill, Rest, Room, Tool } from "./components/bits";
import { Column, Nothing, Page } from "./components/frame";
import { changeLook } from "./components/words";
import { Diff } from "./diff";
import { factsOf } from "./facts";
import { Guide } from "./guide";
import { Overview } from "./overview";
import { openChange, pathOf, Review, TABS } from "./review";
import { Router } from "./router";
import { sync } from "./sync";

export const Change = feature("change", {
  sync,
  uses: { Router, Review },
  state: {},
  actions: {},
  view: (_s, _a, db, { Router, Review }) => {
    const { state: s, actions: a } = Review;
    const { id, tab } = openChange(Router.state.path) ?? { id: "", tab: "Overview" as const };
    const change = db.changes.get(id);
    const go = (path: string) => () => Router.actions.push({ path });
    if (!change) return <Page title="No such change"><Column label="Change"><Nothing title="This change isn't here" detail="It may belong to a repository that is no longer here." /></Column></Page>;
    const { approval, parked, stuck } = factsOf(change, db);
    const task = db.tasks.get(change.taskId);
    const starred = s.stars.includes(id);
    return (
      <Stack gap="none" height="fill" width="fill" label={change.title}>
        <Stack direction="row" gap="none" align="center">
          <Room width={8} height={43} />
          <Stack>
            <Press label={task ? `Task: ${task.title}` : "No task"} variant="ghost" compact onPress={task ? go(`/tasks/${task.id}`) : () => a.menu({ id: "more" })}>
              <Stack maxWidth={180}><Text size="sm" color="muted" truncate>{task?.title ?? "No task"}</Text></Stack>
            </Press>
          </Stack>
          <Icon name="chevronRight" size={12} color="muted" />
          <Room width={8} />
          <Icon name="change" color="success" />
          <Room width={8} />
          <Text size="sm" weight="medium" truncate>{change.title}</Text>
          <Room width={8} />
          <Count added={change.added} removed={change.removed} />
          <Tool label={starred ? "Remove from favorites" : "Favorite"} icon="star" color={starred ? "warning" : "muted"} onPress={() => a.star({ id })} />
          <Tool id="menu-more" label="More" icon="more" on={s.menu === "more"} onPress={() => a.menu({ id: "more" })} />
          <Rest />
          <Stack>
            <Press id="menu-link" label={`Copy from ${change.repo}`} variant="ghost" compact onPress={() => a.menu({ id: "link" })}>
              <Stack direction="row" gap="sm" align="center"><Icon name="change" color="muted" /><Text size="xs" mono color="muted" truncate>{`${change.repo}#${change.commitSha.slice(0, 7)}`}</Text></Stack>
            </Press>
          </Stack>
          <Tool label={s.side ? "Full width" : "Show the list"} icon="expand" onPress={() => a.flip({ what: "side" })} />
          <Room width={8} />
        </Stack>
        <Room height={8} />
        <Stack direction="row" gap="none" align="center">
          <Room width={13} />
          <Stack direction="row" gap="sm" label="Pages of this change" width="fill">
            {TABS.map((one) => <Pill key={one} label={one} on={one === tab} onPress={go(pathOf(id, one))} />)}
          </Stack>
          <Stack direction="row" gap="sm" width="fill" align="center">
            <Rest />
            {parked && <Pill label="Drop it" onPress={() => a.unpark({ id, drop: true })} />}
            {parked && <Pill label="Send back to be fixed" main onPress={() => a.unpark({ id, drop: false })} />}
            {stuck && <Pill label="Answer in the inbox" main onPress={go("/")} />}
            {approval && <Pill label="Squash & merge" icon="change" main onPress={() => a.answer({ decisionId: approval.id, choice: 0 })} />}
            {!approval && !parked && !stuck && <Text size="sm" color="muted" truncate>{changeLook[change.state].label}</Text>}
            <Pill label="Agent" icon="pointer" on={s.agent} onPress={() => a.flip({ what: "agent" })} />
          </Stack>
          <Room width={8} />
        </Stack>
        <Room height={8} />
        {s.error && <Banner title="That didn't go through" message={s.error} color="danger" />}
        <Stack direction="row" gap="none" height="fill">
          {tab === "Overview" ? <Overview /> : tab === "Guide" ? <Guide /> : <Diff />}
          {s.agent && <Talk />}
        </Stack>
      </Stack>
    );
  },
});
