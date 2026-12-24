// The sidebar, the page beside it, and signing in.
import { Icon, Input, Press, Scroll, Stack, Surface, Text, feature, matchPath, secret, type Node } from "doomed";
import { Agents } from "./agents";
import { Change } from "./change";
import { Changes } from "./changes";
import { Code } from "./code";
import { Logo } from "./components/marks";
import { Inbox } from "./inbox";
import { Router } from "./router";
import { sync } from "./sync";
import { Task } from "./task";
import { Tasks } from "./tasks";

const PAGES = [
  { pattern: "/", view: () => <Inbox /> },
  { pattern: "/tasks", view: () => <Tasks /> },
  { pattern: "/tasks/:id", view: () => <Task /> },
  { pattern: "/changes", view: () => <Changes /> },
  { pattern: "/changes/:id", view: () => <Change /> },
  { pattern: "/code/:repo", view: () => <Code /> },
  { pattern: "/agents", view: () => <Agents /> },
];

export const Shell = feature("shell", {
  sync,
  uses: { Router },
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
  view: (s, a, db, { Router }) => {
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
                    <Text color="muted">Run this on the hub's computer, and paste the key that it prints.</Text>
                  </Stack>
                  <Surface color="surfaceLow" padding="sm"><Text size="sm" mono>bun run hub key</Text></Surface>
                </Stack>
                <Stack gap="sm">
                  <Input label="Key" secure width="fill" value={s.key} onChange={(key) => a.typeKey({ key })} onSubmit={() => a.signIn()} />
                  <Press label="Sign in" color="accent" width="fill" disabled={!s.key.trim()} onPress={() => a.signIn()}><Stack align="center"><Text>Sign in</Text></Stack></Press>
                </Stack>
              </Stack>
            </Surface>
          </Surface>
          <Stack height="fill" />
        </Stack>
      );
    }

    const { path } = Router.state;
    const waiting = db.decisions.by("byStatus", "open").length;
    const link = (to: string, label: string, icon: Node, end?: Node) => {
      const here = to === "/" ? matchPath("/", path) !== null : path === to || path.startsWith(`${to}/`);
      return (
        <Press key={to} label={label} variant="ghost" compact width="fill" selected={here} onPress={() => Router.actions.push({ path: to })}>
          <Stack direction="row" gap="sm" align="center">
            {icon}
            <Stack width="fill"><Text truncate weight={here ? "medium" : undefined}>{label}</Text></Stack>
            {end}
          </Stack>
        </Press>
      );
    };
    const icon = (name: string) => <Icon name={name} size={16} color="muted" />;
    const page = PAGES.find(({ pattern }) => matchPath(pattern, path));
    return (
      <Stack direction="row" height="fill" gap="none">
        <Surface color="surfaceLow" width="sidebar" maxWidth={224} height="fill" radius="none" border="none" padding="sm" label="Sidebar">
          <Stack
            gap="md"
            height="fill"
            end={
              <Stack gap="xs">
                {db.sync.status === "offline" && <Text size="sm" color="warning" role="status">Offline. Your answers go out later.</Text>}
                <Press label="Sign out" variant="ghost" compact width="fill" onPress={() => a.signOut()}><Text color="muted">Sign out</Text></Press>
              </Stack>
            }
          >
            <Surface color="surfaceLow" padding="xs" radius="none" border="none">
              <Stack direction="row" gap="sm" align="center">
                <Logo />
                <Text size="lg" weight="bold">Vein</Text>
              </Stack>
            </Surface>
            <Stack gap="none" label="Pages">
              {link("/", "Inbox", icon("inbox"), waiting > 0 && <Text size="sm" weight="bold" color="danger">{String(waiting)}</Text>)}
              {link("/tasks", "Tasks", icon("board"))}
              {link("/changes", "Changes", icon("pr"))}
              {link("/agents", "Agents", icon("bot"))}
            </Stack>
            <Scroll label="Repositories" height="fill">
              <Stack gap="none">
              <Surface color="surfaceLow" padding="xs" radius="none" border="none"><Text size="sm" color="muted">Repositories</Text></Surface>
              {db.repos.all().map((repo) => link(`/code/${repo.id}`, repo.id, icon("hash"), (repo.problem || (!repo.engineOnline && !repo.readOnly)) && <Text size="sm" color="warning">Down</Text>))}
              </Stack>
            </Scroll>
          </Stack>
        </Surface>
        <Stack width="fill" height="fill" label="Page">
          {page ? page.view() : <Text>There is nothing at this address.</Text>}
        </Stack>
      </Stack>
    );
  },
});
