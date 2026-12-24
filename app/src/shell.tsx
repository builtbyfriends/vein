// The strip at the top, the icons at the left, the page inside them, and signing in.
import { Canvas, Icon, Input, Press, Stack, Surface, Text, feature, matchPath, secret } from "doomed";
import { Agents } from "./agents";
import { Change } from "./change";
import { Changes } from "./changes";
import { Code } from "./code";
import { Rest, Room, Tool } from "./components/bits";
import { Logo } from "./components/marks";
import { Nothing } from "./components/frame";
import { sectionOf } from "./components/words";
import { Inbox } from "./inbox";
import { openChange, Review } from "./review";
import { Router } from "./router";
import { sync } from "./sync";
import { Task } from "./task";
import { Tasks } from "./tasks";

const PAGES = [
  { pattern: "/", view: () => <Inbox /> },
  { pattern: "/tasks", view: () => <Tasks /> },
  { pattern: "/tasks/:id", view: () => <Task /> },
  { pattern: "/changes", view: () => <Surface color="surface" border="none" padding="md"><Nothing title="Pick a change" detail="Agents send these. The ones that can't be undone wait for you." /></Surface> },
  { pattern: "/changes/:id", view: () => <Change /> },
  { pattern: "/changes/:id/guide", view: () => <Change /> },
  { pattern: "/changes/:id/diff", view: () => <Change /> },
  { pattern: "/code/:repo", view: () => <Code /> },
  { pattern: "/agents", view: () => <Agents /> },
];

/** Tabs in the strip. */
const MOST_TABS = 5;

export const Shell = feature("shell", {
  sync,
  uses: { Router, Review },
  state: { key: secret() },
  actions: {
    typeKey: {
      input: { key: secret() },
      run: (s, { key }) => {
        s.key = key;
      },
    },
    signIn: {
      run: (s, _, { sync }) => {
        if (!s.key.trim()) return;
        sync.setAuth({ token: s.key.trim() });
        s.key = "";
      },
    },
    signOut: { run: (_s, _, { sync }) => sync.signOut() },
  },
  view: (s, a, db, { Router, Review }) => {
    if (db.sync.status === "auth_required") {
      return (
        <Stack height="fill" align="center" label="Sign in">
          <Stack height="fill" />
          <Surface padding="md" radius="none" border="none">
            <Surface padding="md" radius="lg" maxWidth={380} shadow="md">
              <Stack gap="lg">
                <Stack gap="md">
                  <Logo />
                  <Stack gap="xs">
                    <Text size="xl" role="heading">Sign in to Vein</Text>
                    <Text size="sm" color="muted">Run this on the hub's computer, and paste the key that it prints.</Text>
                  </Stack>
                  <Surface color="surfaceLow" padding="sm"><Text size="xs" mono>bun run hub key</Text></Surface>
                </Stack>
                <Stack gap="sm">
                  <Input label="Key" secure width="fill" value={s.key} onChange={(key) => a.typeKey({ key })} onSubmit={() => a.signIn()} />
                  <Press label="Sign in" color="accent" width="fill" disabled={!s.key.trim()} onPress={() => a.signIn()}><Stack align="center"><Text size="sm">Sign in</Text></Stack></Press>
                </Stack>
              </Stack>
            </Surface>
          </Surface>
          <Stack height="fill" />
        </Stack>
      );
    }

    const { path, history, index } = Router.state;
    const go = (to: string) => () => Router.actions.push({ path: to });
    const reviewing = path === "/changes" || !!openChange(path);
    const here = openChange(path)?.id;
    const listed = reviewing && Review.state.side;
    const waiting = db.decisions.by("byStatus", "open");
    const page = PAGES.find(({ pattern }) => matchPath(pattern, path));
    // The changes that someone looked at, and then the ones that they should.
    const tabs = [...new Set([...history.map((one) => openChange(one)?.id ?? ""), ...waiting.map(({ changeId }) => changeId)])]
      .flatMap((id) => db.changes.get(id) ?? [])
      .filter(({ id, state }) => id === here || !["Merged", "Closed"].includes(sectionOf[state]))
      .filter(({ id }, index, all) => id === here || index >= all.length - MOST_TABS);
    const firstRepo = db.repos.all()[0]?.id;
    const rail = (to: string, label: string, icon: string, dot = false) => {
      const on = to === "/" ? path === "/" : path.startsWith(to.startsWith("/code/") ? "/code/" : to);
      return (
        <Stack key={to} gap="none">
          <Press label={label} variant="ghost" compact selected={on} onPress={go(to)}>
            <Stack direction="row" gap="none" align="center">
              <Room height={22} />
              <Icon name={icon} color={on ? "text" : "muted"} />
              {dot && <Canvas plain label="Something waits for you" width={4} height={16} shapes={[{ circle: true, x: 2, y: 3, radius: 2, color: "accent" }]} />}
            </Stack>
          </Press>
          <Room height={6} />
        </Stack>
      );
    };
    return (
      <Stack height="fill" gap="none" onDragStart={Review.state.menu ? () => Review.actions.shut({}) : undefined} dragSlop={0}>
        <Stack direction="row" gap="none" align="center" label="Open changes">
          <Room width={10} height={42} />
          <Stack direction="row" gap="none" width="fill" maxWidth={listed ? 339 : 140} align="center">
            <Tool label={Review.state.side ? "Hide the list" : "Show the list"} icon="sidebar" onPress={() => Review.actions.flip({ what: "side" })} />
            <Rest />
            <Tool id="menu-history" label="Recent pages" icon="history" onPress={() => Review.actions.menu({ id: "history" })} />
            <Tool label="Back" icon="previous" color={index > 0 ? "text" : "muted"} onPress={() => Router.actions.back({})} />
            <Tool label="Forward" icon="next" color={index < history.length - 1 ? "text" : "muted"} onPress={() => Router.actions.forward({})} />
          </Stack>
          <Stack direction="row" gap="xs" align="center" width="fill">
            {tabs.map((change) => (
              <Stack key={change.id} width="fill" maxWidth={220}>
                <Press label={`Tab: ${change.title}`} variant={change.id === here ? "default" : "ghost"} compact width="fill" onPress={go(`/changes/${change.id}`)}>
                  <Stack direction="row" gap="sm" align="center">
                    <Icon name="change" color="success" />
                    <Stack width="fill"><Text size="sm" color={change.id === here ? undefined : "muted"} truncate>{change.title}</Text></Stack>
                  </Stack>
                </Press>
              </Stack>
            ))}
            <Tool label="Open another change" icon="plus" onPress={go("/changes")} />
            <Rest />
            {db.sync.status === "offline" && <Text size="sm" color="warning" role="status" truncate>Offline. Your answers go out later.</Text>}
          </Stack>
          <Room width={10} />
        </Stack>
        <Stack direction="row" gap="none" height="fill">
          <Stack width="fill" maxWidth={47} height="fill" align="center" gap="none" label="Sidebar">
            <Room height={10} />
            <Logo />
            <Room height={12} />
            {rail("/", "Inbox", "inbox", waiting.length > 0)}
            {rail("/tasks", "Tasks", "board")}
            {rail("/agents", "Agents", "pointer")}
            {rail("/changes", "Reviews", "change", waiting.some(({ changeId }) => changeId))}
            {firstRepo && rail(`/code/${firstRepo}`, "Code", "folder")}
            <Rest />
            <Tool label="Sign out" icon="leave" onPress={() => a.signOut({})} />
            <Room height={12} />
          </Stack>
          {listed && <Changes />}
          <Surface width="fill" height="fill" padding="none" radius="md" label="Page">
            <Stack height="fill" gap="none">{page ? page.view() : <Text>There is nothing at this address.</Text>}</Stack>
          </Surface>
          <Room width={8} />
        </Stack>
        <Room height={8} />
      </Stack>
    );
  },
});
