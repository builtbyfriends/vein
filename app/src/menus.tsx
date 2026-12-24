// The menus of the review page. One is open at a time, over everything else.
import { Divider, Overlay, Scroll, Stack, Text, feature, type Node, type Placement } from "doomed";
import { Clock } from "./clock";
import { Card, Room, Tool } from "./components/bits";
import { CommitRow, Either, Entries, Setting, type Entry } from "./components/menu";
import { EditCard, editAt } from "./components/edit";
import { filesOf, groupOf } from "./components/patch";
import { ago, changeLook, line } from "./components/words";
import { factsOf } from "./facts";
import { filesIn } from "./reading";
import { cardId, openChange, Review } from "./review";
import { Router } from "./router";
import { sync } from "./sync";

export const Menus = feature("menus", {
  sync,
  uses: { Router, Review, Clock },
  state: {},
  actions: {},
  view: (_s, _a, db, { Router, Review, Clock }) => {
    const { state: s, actions: a } = Review;
    const { menu } = s;
    if (!menu) return null;
    const id = openChange(Router.state.path)?.id ?? "";
    const change = db.changes.get(id);
    const go = (path: string) => {
      a.shut({});
      Router.actions.push({ path });
    };
    const show = (anchor: string, label: string, children: Node, placement: Placement = "bottom-start", maxWidth?: number) => (
      <Overlay kind="popover" open label={label} anchor={anchor} placement={placement} maxWidth={maxWidth} onDismiss={() => a.menu({ id: menu })}>
        <Card label={label}>{children}</Card>
      </Overlay>
    );

    if (menu === "history") {
      const seen = [...new Set(Router.state.history.toReversed())];
      const taskNamed = (path: string) => {
        const title = db.tasks.get(path.replace("/tasks/", ""))?.title;
        return title && `Task: ${title}`;
      };
      const nameOf = (path: string) => db.changes.get(openChange(path)?.id ?? "")?.title ?? taskNamed(path) ?? { "/": "Inbox", "/tasks": "Tasks", "/changes": "Reviews", "/agents": "Agents" }[path] ?? path.replace("/code/", "");
      // The tabs of a change are one page here.
      const pageOf = (path: string) => openChange(path)?.id ?? path;
      const entries = seen
        .filter((path, index) => seen.findIndex((one) => pageOf(one) === pageOf(path)) === index)
        .slice(0, 12)
        .map((path): Entry => ({ icon: openChange(path) ? "change" : "page", label: nameOf(path), onPress: () => go(path) }));
      return show("menu-history", "Recent pages", <Entries groups={[entries]} />);
    }
    if (menu === "settings") {
      return show(
        "menu-settings",
        "View settings",
        <Stack gap="xs">
          <Either label="Layout" choices={["Blended", "Split"]} on={s.split} onFlip={() => a.flip({ what: "split" })} />
          <Divider />
          <Stack gap="none">
            <Setting label="Underline names from this change" on={s.names} onFlip={() => a.flip({ what: "names" })} />
            <Setting label="Wrap lines" on={s.wrap} onFlip={() => a.flip({ what: "wrap" })} />
            <Setting label="Show changed lines per file" on={s.counts} onFlip={() => a.flip({ what: "counts" })} />
          </Stack>
          <Divider />
          <Stack gap="none">
            <Either label="File list" choices={["Tree", "Flat"]} on={s.flat} onFlip={() => a.flip({ what: "flat" })} />
            <Either label="Grouping" choices={["File type", "None"]} on={s.ungrouped} onFlip={() => a.flip({ what: "ungrouped" })} />
            <Setting label="Minimize generated" on={s.small} onFlip={() => a.flip({ what: "small" })} />
            <Either label="Test files" choices={["Source", "Preview"]} on={s.preview} onFlip={() => a.flip({ what: "preview" })} />
            <Setting label="Hide reviewed" on={s.hide} onFlip={() => a.flip({ what: "hide" })} />
          </Stack>
          <Room width={284} />
        </Stack>,
        "bottom-end",
      );
    }
    if (menu === "repos") {
      const entry = (repo: string, label: string): Entry => ({ icon: s.repo === repo ? "check" : "folder", label, onPress: () => a.pickRepo({ repo }) });
      return show("menu-repos", "Repositories", <Entries groups={[[entry("", "All repositories")], db.repos.all().map(({ id }) => entry(id, id))]} />, "bottom-end");
    }
    if (!change) return null;
    if (menu.startsWith("edit:")) {
      const files = filesIn(change, db.commits.by("byChange", id).filter((commit) => s.commits.includes(commit.id)).toSorted((one, other) => one.order - other.order));
      const found = editAt(files, menu);
      return found ? show(menu, "What changed in this line", <EditCard {...found} />, "top-start", 900) : null;
    }

    if (menu === "commits") {
      const commits = db.commits.by("byChange", id).toSorted((one, other) => (s.oldest ? one.order - other.order : other.order - one.order));
      return show(
        "menu-commits",
        "Commits",
        <Stack gap="xs">
          <Entries groups={[[{ icon: s.commits.length === 0 ? "statusDone" : "commit", label: "All commits", detail: String(commits.length), onPress: () => a.pickCommit({ id: "" }) }]]} />
          <Divider />
          <Stack direction="row" gap="none" align="center">
            <Room width={9} />
            <Stack width="fill"><Text size="sm" weight="medium">Specific commits</Text></Stack>
            <Tool label={s.oldest ? "Newest first" : "Oldest first"} icon={s.oldest ? "up" : "down"} onPress={() => a.flip({ what: "oldest" })} />
          </Stack>
          <Scroll label="Commit list" maxHeight={420} gap="none">
            {commits.map((commit) => (
              <CommitRow key={commit.id} title={commit.title} detail={line(commit.sha.slice(0, 7), ago(Clock.state.now, commit.at))} on={s.commits.length === 0 || s.commits.includes(commit.id)} onPress={() => a.pickCommit({ id: commit.id })} />
            ))}
          </Scroll>
          <Room width={300} />
        </Stack>,
      );
    }
    if (menu === "task") {
      const tasks = db.tasks.by("byRepo", change.repo).filter((task) => task.id !== change.taskId).toSorted((one, other) => other.updatedAt - one.updatedAt).slice(0, 20);
      const entries = tasks.map((task): Entry => ({ icon: "board", label: task.title, onPress: () => a.linkTask({ changeId: id, taskId: task.id }) }));
      return show(
        "link-task",
        "Link a task",
        <Scroll label="Tasks to link" maxHeight={360} gap="none">
          {change.taskId && <Entries groups={[[{ icon: "close", label: "Unlink the task", onPress: () => a.linkTask({ changeId: id, taskId: "" }) }]]} />}
          {change.taskId && <Divider />}
          {entries.length > 0 ? <Entries groups={[entries]} /> : <Text size="sm" color="muted">{`There are no other tasks in ${change.repo}.`}</Text>}
        </Scroll>,
        "bottom-end",
      );
    }
    if (menu === "guide") {
      return show(
        "menu-guide",
        "Guide actions",
        <Entries groups={[[{ icon: "statusDone", label: "Mark all as reviewed", onPress: () => a.readAll({ changeId: id, on: true }) }, { icon: "close", label: "Clear reviewed", onPress: () => a.readAll({ changeId: id, on: false }) }]]} />,
        "bottom-end",
      );
    }
    if (menu.startsWith("file:")) {
      const path = menu.slice("file:".length);
      const file = filesOf(change.diff).find((one) => one.path === path);
      const isTest = groupOf(path) === "Tests" && s.preview;
      const source = `source:${path}`;
      const isOpen = s.open[cardId(path)] ?? true;
      const lines = file?.hunks.flatMap(({ lines }) => lines.filter(({ now }) => now > 0).map(({ text }) => text)) ?? [];
      return show(
        `more:${path}`,
        `Actions for ${path}`,
        <Entries
          groups={[
            [
              { icon: isOpen ? "up" : "down", label: isOpen ? "Fold" : "Unfold", onPress: () => { a.toggle({ id: cardId(path), open: !isOpen }); a.shut({}); } },
              isTest && { icon: "script", label: s.open[source] ? "Show what the tests check" : "Show the test code", onPress: () => { a.toggle({ id: source, open: !s.open[source] }); a.shut({}); } },
            ],
            [{ icon: "copy", label: "Copy path", onPress: () => a.copy({ text: path }) }, { icon: "copy", label: file?.isNew ? "Copy file" : "Copy these lines", onPress: () => a.copy({ text: lines.join("\n") }) }],
          ]}
        />,
        "bottom-end",
      );
    }

    const { approval, parked, stuck } = factsOf(change, db);
    const clone = db.repos.get(change.repo)?.cloneUrl ?? "";
    const copies: Entry[] = [
      { icon: "link", label: "Copy link", onPress: () => a.copy({ text: `${clone.split("/r/")[0]}/changes/${id}` }) },
      { icon: "shell", label: "Copy clone command", onPress: () => a.copy({ text: `git clone ${clone}` }) },
      { icon: "commit", label: "Copy commit", detail: change.commitSha.slice(0, 7), onPress: () => a.copy({ text: change.commitSha }) },
      { icon: "page", label: "Copy title", onPress: () => a.copy({ text: change.title }) },
    ];
    if (menu === "link") return show("menu-link", "Copy", <Entries groups={[copies]} />, "bottom-end");
    const starred = s.stars.includes(id);
    return show(
      "menu-more",
      "Change actions",
      <Entries
        groups={[
          [
            { icon: "board", label: change.taskId ? "Open the task" : "Create a task", onPress: () => (change.taskId ? go(`/tasks/${change.taskId}`) : a.makeTask({ changeId: id })) },
            approval && { icon: "change", label: "Squash & merge", onPress: () => a.answer({ decisionId: approval.id, choice: 0 }) },
            parked && { icon: "change", label: "Send back to be fixed", onPress: () => a.unpark({ id, drop: false }) },
            stuck && { icon: "inbox", label: "Answer in the inbox", onPress: () => go("/") },
          ],
          copies,
          [{ icon: "star", label: starred ? "Remove from favorites" : "Favorite", onPress: () => a.star({ id }) }],
          [
            approval && { icon: "close", label: "Close", color: "danger", detail: "Doesn't merge", onPress: () => a.answer({ decisionId: approval.id, choice: 1 }) },
            parked && { icon: "close", label: "Drop it", color: "danger", detail: changeLook.abandoned.label, onPress: () => a.unpark({ id, drop: true }) },
          ],
        ]}
      />,
    );
  },
});
