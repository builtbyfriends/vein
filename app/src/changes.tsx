// The list beside a change: what waits for a review, and what came of the others.
import { Divider, Icon, Press, Scroll, Stack, Text, choice, feature } from "doomed";
import { Clock } from "./clock";
import { Caret, Pill, Rest, Room, Tool } from "./components/bits";
import { ago, changeLook, SECTIONS, sectionOf, type Section } from "./components/words";
import { openChange, Review } from "./review";
import { Router } from "./router";
import { sync } from "./sync";

const MOST = 60;
const SHOWS = ["To review", "All"] as const;
const LOW: readonly Section[] = ["Merged", "Closed"];

export const Changes = feature("changes", {
  sync,
  uses: { Router, Review, Clock },
  state: { show: choice(SHOWS, "All") },
  actions: {
    pick: {
      input: { show: choice(SHOWS) },
      run: (s, { show }) => {
        s.show = show;
      },
    },
  },
  view: (s, a, db, { Router, Review, Clock }) => {
    const current = openChange(Router.state.path)?.id;
    const waits = new Set(db.decisions.by("byStatus", "open").map(({ changeId }) => changeId));
    const all = db.changes
      .all()
      .filter((change) => !Review.state.repo || change.repo === Review.state.repo)
      .toSorted((one, other) => other.landedAt - one.landedAt);
    const shown = s.show === "To review" ? all.filter(({ id, state }) => waits.has(id) || state === "waiting") : all;
    const section = (title: Section) => {
      const held = shown.filter(({ state }) => sectionOf[state] === title);
      if (held.length === 0) return null;
      const id = `list:${title}`;
      const open = Review.state.open[id] ?? !LOW.includes(title);
      return (
        <Stack key={title} gap="none" label={title}>
          <Stack>
            <Press label={`${title} (${held.length})`} variant="ghost" compact a11y={{ role: "button", expanded: open }} onPress={() => Review.actions.toggle({ id, open: !open })}>
              <Stack direction="row" gap="xs" align="center">
                <Text size="sm" color={LOW.includes(title) ? undefined : "muted"} truncate>{title}</Text>
                <Text size="sm" color="muted" truncate>{String(held.length)}</Text>
                <Caret open={open} />
              </Stack>
            </Press>
          </Stack>
          {open &&
            held.slice(0, MOST).map((change) => (
              <Press key={change.id} label={change.title} variant="ghost" compact width="fill" selected={change.id === current} onPress={() => Router.actions.push({ path: `/changes/${change.id}` })}>
                <Stack direction="row" gap="none" align="center" end={<Text size="sm" color="muted" truncate>{ago(Clock.state.now, change.landedAt)}</Text>}>
                  <Icon name="change" label={changeLook[change.state].label} color={changeLook[change.state].tone} />
                  <Room width={8} height={26} />
                  <Stack width="fill"><Text size="sm" truncate>{change.title}</Text></Stack>
                </Stack>
              </Press>
            ))}
          {open && held.length > MOST && <Text size="sm" color="muted">{`These are the newest ${MOST}.`}</Text>}
          {open && <Room height={12} />}
        </Stack>
      );
    };
    return (
      <Stack direction="row" gap="none" width="fill" maxWidth={302} height="fill">
        <Room width={10} />
        <Stack label="Reviews" gap="none" width="fill" height="fill">
          <Stack direction="row" gap="none" align="center">
            <Room width={10} height={44} />
            <Text size="sm" weight="medium" role="heading" truncate>Reviews</Text>
            <Rest />
            <Tool label="New task" icon="compose" color="text" onPress={() => Router.actions.push({ path: "/tasks" })} />
          </Stack>
          <Stack direction="row" gap="xs" align="center">
            {SHOWS.map((show) => <Pill key={show} label={show} count={show === "To review" ? waits.size || undefined : undefined} on={s.show === show} onPress={() => a.pick({ show })} />)}
            <Rest />
            {Review.state.repo && <Text size="sm" color="muted" truncate>{Review.state.repo}</Text>}
            <Tool id="menu-repos" label="Show one repository" icon="filter" color={Review.state.repo ? "text" : "muted"} onPress={() => Review.actions.menu({ id: "repos" })} />
          </Stack>
          <Room height={8} />
          <Scroll label="Change list" height="fill" gap="none">{SECTIONS.filter((one) => !LOW.includes(one)).map(section)}{shown.length === 0 && <Text size="sm" color="muted">Nothing waits for your review.</Text>}</Scroll>
          <Divider />
          <Room height={8} />
          <Scroll label="Finished" maxHeight={360} gap="none">{LOW.map(section)}</Scroll>
          <Room height={8} />
        </Stack>
        <Room width={10} />
      </Stack>
    );
  },
});
