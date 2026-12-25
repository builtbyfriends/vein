// The frame of a change: where it is, its three pages, and what someone can do with it.
import { Banner, Icon, Menu, Press, Stack, Text, feature, text } from "doomed";
import { Talk } from "./agent";
import { ChangeIcon, Count, MenuTool, Pill, Tool } from "./components/bits";
import { Column, Nothing, Page } from "./components/frame";
import { changeLook } from "./components/words";
import { Diff } from "./diff";
import { factsOf } from "./facts";
import { Guide } from "./guide";
import { changeItems, copyItems, taskItems } from "./menus";
import { Overview } from "./overview";
import { openChange, pathOf, Review, TABS } from "./review";
import { Router } from "./router";
import { sync } from "./sync";

export const Change = feature("change", {
  sync,
  uses: { Router, Review },
  state: { asked: text() },
  actions: {},
  timers: {
    /** The hub reads the code of a change from Git once someone opens it. */
    read: {
      every: (_s, db) => (db?.changes.all().some(({ unread }) => unread) ? 250 : null),
      run: (s, { db, mutate, uses }) => {
        const id = openChange(uses.Router.state.path)?.id ?? "";
        if (s.asked === id) return;
        s.asked = id;
        if (db.changes.get(id)?.unread) mutate.openChange({ id });
      },
    },
  },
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
      <Stack gap="sm" height="fill" width="fill" label={change.title}>
        <Stack direction="row" gap="none" align="center" spread minHeight={43} padding={{ x: "sm", y: "none" }}>
          <Stack direction="row" gap="none" align="center">
            {task ? (
              <Stack>
                <Press label={`Task: ${task.title}`} variant="ghost" compact onPress={go(`/tasks/${task.id}`)}>
                  <Stack maxWidth={180}><Text size="sm" color="muted" truncate>{task.title}</Text></Stack>
                </Press>
              </Stack>
            ) : (
              <Menu id="menu-task" label="Tasks for this change" triggerLabel="No task" items={taskItems(change, db, Review)} trigger={<Text size="sm" color="muted" truncate>No task</Text>} />
            )}
            <Stack direction="row" gap="sm" align="center">
              <Icon name="chevronRight" size={12} color="muted" />
              <ChangeIcon />
              <Text size="sm" truncate>{change.title}</Text>
              <Count added={change.added} removed={change.removed} />
            </Stack>
            <Tool label={starred ? "Remove from favorites" : "Favorite"} icon="star" color={starred ? "warning" : "muted"} onPress={() => a.star({ id })} />
            <MenuTool id="menu-more" label="Change actions" triggerLabel="More" icon="more" items={changeItems(change, db, Review, Router)} />
          </Stack>
          <Stack direction="row" gap="none" align="center">
            <Menu
              id="menu-link"
              label="Copy"
              triggerLabel={`Copy from ${change.repo}`}
              placement="bottom-end"
              items={copyItems(change, db, Review)}
              trigger={<Stack direction="row" gap="sm" align="center"><Icon name="change" color="muted" /><Text size="xs" mono color="muted" truncate>{`${change.repo}#${change.commitSha.slice(0, 7)}`}</Text></Stack>}
            />
            <Tool label={s.side ? "Only show lines" : "Show names"} icon="expand" onPress={() => a.flip({ what: "side" })} />
          </Stack>
        </Stack>
        <Stack direction="row" align="center" spread padding={{ x: "sm", y: "none" }}>
          <Stack direction="row" gap="sm" label="Pages of this change">
            {TABS.map((one) => <Pill key={one} label={one} on={one === tab} onPress={go(pathOf(id, one))} />)}
          </Stack>
          <Stack direction="row" gap="sm" align="center">
            {parked && <Pill label="Drop it" onPress={() => a.unpark({ id, drop: true })} />}
            {parked && <Pill label="Send back to be fixed" main onPress={() => a.unpark({ id, drop: false })} />}
            {stuck && <Pill label="Answer in the inbox" main onPress={go("/inbox")} />}
            {approval && <Pill label="Squash & merge" icon="change" main onPress={() => a.answer({ decisionId: approval.id, choice: 0 })} />}
            {!approval && !parked && !stuck && <Text size="sm" color="muted" truncate>{changeLook[change.state].label}</Text>}
            <Pill label="Agent" icon="pointer" on={s.agent} onPress={() => a.flip({ what: "agent" })} />
          </Stack>
        </Stack>
        {s.error && <Banner title="That didn't go through" message={s.error} color="danger" />}
        <Stack direction="row" gap="none" height="fill" padding={{ x: s.agent || tab !== "Overview" ? "sm" : "none", y: "none" }}>
          {tab === "Overview" ? <Overview /> : tab === "Guide" ? <Guide /> : <Diff />}
          {s.agent && <Talk />}
        </Stack>
      </Stack>
    );
  },
});
