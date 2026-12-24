// The sidebar, the page beside it, and signing in.
import { Icon, Input, Press, Scroll, Stack, Surface, Text, feature, matchPath, secret } from "doomed";
import { Agents } from "./agents";
import { Change } from "./change";
import { Changes } from "./changes";
import { Code } from "./code";
import { Tag } from "./components/tag";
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
        <Surface color="surfaceLow" height="fill" radius="none" border="none">
          <Stack gap="lg" maxWidth={420} label="Sign in">
            <Stack gap="sm">
              <Text size="xl" role="heading">Vein</Text>
              <Text color="muted">Run `bun run hub key` on the hub's computer, and paste the key here.</Text>
            </Stack>
            <Input label="Key" secure width="fill" value={s.key} onChange={(key) => a.typeKey({ key })} onSubmit={() => a.signIn()} />
            <Stack direction="row">
              <Press label="Sign in" color="accent" disabled={!s.key.trim()} onPress={() => a.signIn()} />
            </Stack>
          </Stack>
        </Surface>
      );
    }

    const { path } = Router.state;
    const waiting = db.decisions.by("byStatus", "open").length;
    const link = (to: string, label: string, icon: string, badge?: Parameters<typeof Tag>[0]) => {
      const here = to === "/" ? matchPath("/", path) !== null : path === to || path.startsWith(`${to}/`);
      return (
        <Press key={to} label={label} variant="ghost" compact width="fill" selected={here} onPress={() => Router.actions.push({ path: to })}>
          <Stack
            direction="row"
            align="center"
            start={
              <Stack direction="row" gap="sm" align="center">
                <Icon name={icon} size={16} color={here ? "text" : "muted"} />
                <Text>{label}</Text>
              </Stack>
            }
            end={badge && <Tag label={badge.label} color={badge.color} />}
          />
        </Press>
      );
    };
    const page = PAGES.find(({ pattern }) => matchPath(pattern, path));
    return (
      <Stack direction="row" height="fill" gap="none">
        <Surface width="sidebar" height="fill" radius="none" padding="sm" label="Sidebar">
          <Stack
            gap="md"
            height="fill"
            end={
              <Stack gap="xs">
                {db.sync.status === "offline" && <Text size="sm" color="warning" role="status">Offline. Your answers go out later.</Text>}
                <Press label="Sign out" variant="ghost" compact onPress={() => a.signOut()} />
              </Stack>
            }
          >
            <Text size="lg" weight="bold">Vein</Text>
            <Stack gap="xs" label="Pages">
              {link("/", "Inbox", "inbox", waiting > 0 ? { label: String(waiting), color: "danger" } : undefined)}
              {link("/tasks", "Tasks", "check")}
              {link("/changes", "Changes", "pr")}
              {link("/agents", "Agents", "bot")}
            </Stack>
            <Scroll label="Repositories" height="fill">
              <Stack gap="xs">
                <Text size="sm" color="muted">Repositories</Text>
                {db.repos.all().map((repo) => link(`/code/${repo.id}`, repo.id, "file", repo.problem || !repo.engineOnline ? { label: "Down", color: "warning" } : undefined))}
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
