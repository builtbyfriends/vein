// What opens over the review pages: the settings, the commits, and what an edited line was.
import { Divider, Icon, Press, Scroll, Stack, Text, feature, type Node, type Placement } from "doomed";
import { Clock } from "./clock";
import { Over, Room, Tool } from "./components/bits";
import { EditCard, editAt } from "./components/edit";
import { CommitRow, Either, Setting } from "./components/settings";
import { ago, line } from "./components/words";
import { filesIn } from "./reading";
import { openChange, Review } from "./review";
import { Router } from "./router";
import { sync } from "./sync";

export const Panels = feature("panels", {
  sync,
  uses: { Router, Review, Clock },
  state: {},
  actions: {},
  view: (_s, _a, db, { Router, Review, Clock }) => {
    const { state: s, actions: a } = Review;
    const { panel } = s;
    const change = db.changes.get(openChange(Router.state.path)?.id ?? "");
    if (!panel || !change) return null;
    const show = (anchor: string, label: string, children: Node, placement: Placement = "bottom-start") => (
      <Over anchor={anchor} label={label} placement={placement} onDismiss={() => a.show({ panel: "" })}>{children}</Over>
    );
    if (panel === "settings") {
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
    const all = db.commits.by("byChange", change.id).toSorted((one, other) => one.order - other.order);
    if (panel === "commits") {
      return show(
        "menu-commits",
        "Commits",
        <Stack gap="xs">
          <Press label="All commits" variant="ghost" compact width="fill" onPress={() => a.pickCommit({ id: "" })}>
            <Stack direction="row" gap={10} align="center" minHeight={22} end={<Text size="xs" color="muted">{String(all.length)}</Text>}>
              <Icon name={s.commits.length === 0 ? "statusDone" : "commit"} color="muted" />
              <Text size="sm">All commits</Text>
            </Stack>
          </Press>
          <Divider />
          <Stack direction="row" gap="none" align="center">
            <Room width={9} />
            <Stack width="fill"><Text size="sm" weight="medium">Specific commits</Text></Stack>
            <Tool label={s.oldest ? "Newest first" : "Oldest first"} icon={s.oldest ? "up" : "down"} onPress={() => a.flip({ what: "oldest" })} />
          </Stack>
          <Scroll label="Commit list" maxHeight={420} gap="none">
            {(s.oldest ? all : all.toReversed()).map((commit) => (
              <CommitRow key={commit.id} title={commit.title} detail={line(commit.sha.slice(0, 7), ago(Clock.state.now, commit.at))} on={s.commits.length === 0 || s.commits.includes(commit.id)} onPress={() => a.pickCommit({ id: commit.id })} />
            ))}
          </Scroll>
          <Room width={300} />
        </Stack>,
      );
    }
    const found = editAt(filesIn(change, all.filter(({ id }) => s.commits.includes(id))), panel);
    return found && <EditCard {...found} onDismiss={() => a.show({ panel: "" })} />;
  },
});
