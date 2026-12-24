// A repository's files on trunk, and how to get them.
import { Banner, Icon, Input, Press, Scroll, Stack, Surface, Text, Select, feature, map, matchPath, text } from "doomed";
import { Column, Fact, Nothing, Page } from "./components/frame";
import { Tag } from "./components/marks";
import { Plain, Prose } from "./components/prose";
import { count, line } from "./components/words";
import { Router } from "./router";
import { sync } from "./sync";

const MOST = 200;

/** The folders and files directly in `folder`, folders first. Folders end in a slash. */
function inside(paths: readonly string[], folder: string): string[] {
  const names = new Set<string>();
  for (const path of paths) {
    if (!path.startsWith(folder)) continue;
    const rest = path.slice(folder.length);
    const slash = rest.indexOf("/");
    names.add(slash === -1 ? rest : rest.slice(0, slash + 1));
  }
  return [...names].sort((one, other) => Number(other.endsWith("/")) - Number(one.endsWith("/")) || one.localeCompare(other));
}

export const Code = feature("code", {
  sync,
  uses: { Router },
  state: {
    /** By repo: the folder, and the open file. */
    folders: map(text()),
    open: map(text()),
    query: text(),
  },
  actions: {
    enter: {
      input: { repo: text(), folder: text() },
      run: (s, { repo, folder }) => {
        s.folders[repo] = folder;
        s.query = "";
        delete s.open[repo];
      },
    },
    read: {
      input: { repo: text(), path: text() },
      run: (s, { repo, path }, { db, mutate }) => {
        s.open[repo] = path;
        s.query = "";
        if (!db.files.has(`${repo}:${path}`)) mutate.openFile({ repo, path });
      },
    },
    search: {
      input: { query: text() },
      run: (s, { query }) => {
        s.query = query;
      },
    },
    copy: { input: { value: text() }, run: (_s, { value }, { ui }) => ui.copy(value) },
  },
  view: (s, a, db, { Router }) => {
    const id = matchPath("/code/:repo", Router.state.path)?.params.repo ?? "";
    const repo = db.repos.get(id);
    if (!repo) return <Page title="No such repository"><Column label="File"><Nothing title="This repository isn't here" detail="The hub serves the repositories in its hub.json." /></Column></Page>;

    const paths = (db.trees.get(id)?.paths ?? "").split("\n").filter(Boolean);
    const more = db.trees.get(id)?.more ?? 0;
    const folder = s.folders[id] ?? "";
    const openPath = s.open[id] ?? "";
    const readme = paths.find((path) => /^readme(\.\w+)?$/i.test(path)) ?? "";
    const shown = openPath || (folder ? "" : readme);
    const file = shown ? db.files.get(`${id}:${shown}`) : undefined;
    const query = s.query.trim().toLowerCase();
    const names = query ? paths.filter((path) => path.toLowerCase().includes(query)) : inside(paths, folder).map((name) => folder + name);
    const parent = folder.split("/").slice(0, -2).map((part) => `${part}/`).join("");
    const domains = db.domains.by("byRepo", id);
    return (
      <Page
        title={id}
        action={
          <Stack direction="row" gap="sm" align="center" label="Domains">
            <Select id="code-in" label="Repository" value={id} options={db.repos.all().map(({ id }) => ({ value: id, label: id }))} onChange={(repo) => Router.actions.push({ path: `/code/${repo}` })} />
            {domains.map((domain) => (
              <Tag
                key={domain.id}
                label={`${domain.name}: ${domain.broken > 0 ? `${domain.broken} in trouble` : domain.pending > 0 ? `checking ${domain.pending}` : "good"}`}
                tone={domain.broken > 0 ? "danger" : domain.pending > 0 ? "info" : "success"}
              />
            ))}
            <Press label="Copy clone address" variant="outline" compact onPress={() => a.copy({ value: repo.cloneUrl })} />
          </Stack>
        }
      >
        <Stack direction="row" gap="none" height="fill">
          <Surface label="Browse" color="surface" width="sidebar" maxWidth={280} height="fill" padding="sm" radius="none" border="none">
            <Stack gap="sm" height="fill">
              <Input label="Find a file" placeholder="Find a file" width="fill" value={s.query} onChange={(query) => a.search({ query })} />
              {folder && !query && (
                <Press label="Up" variant="ghost" compact width="fill" onPress={() => a.enter({ repo: id, folder: parent })}>
                  <Stack direction="row" gap="sm" align="center">
                    <Icon name="back" color="muted" />
                    <Text size="sm" color="muted">{folder}</Text>
                  </Stack>
                </Press>
              )}
              <Scroll label="Files" height="fill">
                <Stack gap="none">
                {names.slice(0, MOST).map((path) => (
                  <Press
                    key={path}
                    label={path}
                    variant="ghost"
                    compact
                    width="fill"
                    selected={path === shown}
                    onPress={() => (path.endsWith("/") ? a.enter({ repo: id, folder: path }) : a.read({ repo: id, path }))}
                  >
                    <Stack direction="row" gap="sm">
                      <Icon name={path.endsWith("/") ? "chevronRight" : "file"} color="muted" />
                      <Stack width="fill"><Text size="sm" truncate>{(query ? path : path.slice(folder.length)).replace(/\/$/, "")}</Text></Stack>
                    </Stack>
                  </Press>
                ))}
                </Stack>
                {names.length === 0 && <Text size="sm" color="muted">{query ? "No file has that name." : "There are no files here."}</Text>}
                {names.length > MOST && <Text size="sm" color="muted">{`${count(names.length - MOST, "more file")}. Search to find one.`}</Text>}
                {more > 0 && <Text size="sm" color="muted">{`This list leaves out ${count(more, "file")}. Clone the repository to see them.`}</Text>}
              </Scroll>
            </Stack>
          </Surface>
          <Column label="File" width={860}>
            {repo.problem && <Banner title="The hub can't read this repository" message={repo.problem} color="danger" />}
            {repo.readOnly && <Text size="sm" color="muted">{repo.engineOnline ? "You can look at this repository here. Changes land on its own vein-server." : "You can read the code. The hub can't see how its changes are doing, because its vein-server didn't let it in or didn't answer."}</Text>}
            {!repo.problem && !repo.readOnly && !repo.engineOnline && <Banner title="Nothing can land here now" message="Its vein-server doesn't answer. You can still read and clone the code." color="warning" />}
            {repo.upstream && <Banner title="Not the same as upstream" message={repo.upstream} color="warning" />}
            {!openPath && (
              <Stack gap="xs">
                <Text size="xl" role="heading">{id}</Text>
                <Text size="sm" color="muted">{line(repo.description, repo.trunk, repo.headSha.slice(0, 10))}</Text>
              </Stack>
            )}
            {shown ? (
              <Fact label={shown}>
                {!file?.content ? (
                  <Text size="sm" color="muted">{file?.note || (file ? "This file is empty." : "Opening…")}</Text>
                ) : /\.(md|markdown)$/i.test(shown) ? (
                  <Stack label="File contents"><Prose>{file.content}</Prose></Stack>
                ) : (
                  <Plain label="File contents">{file.content}</Plain>
                )}
              </Fact>
            ) : (
              <Text size="sm" color="muted">Pick a file to read it.</Text>
            )}
          </Column>
        </Stack>
      </Page>
    );
  },
});
