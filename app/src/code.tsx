// A repository's files on trunk, and how to get them.
import { Banner, Input, Press, Section, Stack, Text, feature, map, matchPath, text } from "doomed";
import { Plain } from "./components/log";
import { Nothing, Page } from "./components/page";
import { Tag } from "./components/tag";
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
    if (!repo) return <Page title="No such repository" detail="The hub serves the repositories in its hub.json." />;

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
      <Page wide title={id} detail={line(repo.description, repo.trunk, repo.headSha.slice(0, 10))}>
        {repo.problem && <Banner title="The hub can't read this repository" message={repo.problem} color="danger" />}
        {!repo.problem && !repo.engineOnline && <Banner title="Nothing can land here now" message="Its vein-server doesn't answer. You can still read and clone the code." color="warning" />}
        {repo.upstream && <Banner title="Not the same as upstream" message={repo.upstream} color="warning" />}
        <Stack direction="row" gap="sm" align="center">
          <Text size="sm" mono>{repo.cloneUrl}</Text>
          <Press label="Copy address" variant="outline" compact onPress={() => a.copy({ value: repo.cloneUrl })} />
        </Stack>
        {domains.length > 0 && (
          <Stack direction="row" gap="md" label="Areas">
            {domains.map((domain) => (
              <Tag
                key={domain.id}
                label={`${domain.name}: ${domain.broken > 0 ? `${domain.broken} in trouble` : domain.pending > 0 ? `checking ${domain.pending}` : "good"}`}
                color={domain.broken > 0 ? "danger" : domain.pending > 0 ? "info" : "success"}
              />
            ))}
          </Stack>
        )}
        <Stack gap="sm">
          <Input label="Find a file" placeholder="Find a file" width="fill" value={s.query} onChange={(query) => a.search({ query })} />
          {folder && !query && (
            <Stack direction="row" gap="sm" align="center">
              <Press label="Up" variant="outline" compact onPress={() => a.enter({ repo: id, folder: parent })} />
              <Text mono size="sm">{folder}</Text>
            </Stack>
          )}
          <Stack divided gap="none" label="Files">
            {names.slice(0, MOST).map((path) => (
              <Press
                key={path}
                label={path}
                variant="ghost"
                compact
                width="fill"
                selected={path === openPath}
                onPress={() => (path.endsWith("/") ? a.enter({ repo: id, folder: path }) : a.read({ repo: id, path }))}
              >
                <Text mono size="sm">{query ? path : path.slice(folder.length)}</Text>
              </Press>
            ))}
          </Stack>
          {names.length === 0 && <Nothing>{query ? "No file has that name." : "There are no files here."}</Nothing>}
          {names.length > MOST && <Nothing>{`${count(names.length - MOST, "more file")}. Search to find one.`}</Nothing>}
          {more > 0 && <Nothing>{`This list leaves out ${count(more, "file")}. Clone the repository to see them.`}</Nothing>}
        </Stack>
        {shown && (
          <Section title={shown}>
            {file?.content ? <Plain label="File contents">{file.content}</Plain> : <Nothing>{file?.note || (file ? "This file is empty." : "Opening…")}</Nothing>}
          </Section>
        )}
      </Page>
    );
  },
});
