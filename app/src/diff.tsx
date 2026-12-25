// Everything that a change does, file by file, with what people and agents said about it.
import { Input, Scroll, Stack, Surface, Text, feature } from "doomed";
import { Clock } from "./clock";
import { Pill, Tool } from "./components/bits";
import { FileCard } from "./components/file";
import { Ticks } from "./components/ticks";
import { Files, inOrder } from "./components/tree";
import { APART, readingOf } from "./reading";
import { cardId, openChange, Review } from "./review";
import { Router } from "./router";
import { sync } from "./sync";

const TICKS = 15;

export const Diff = feature("diff", {
  sync,
  uses: { Router, Review, Clock },
  state: {},
  actions: {},
  view: (_s, _a, db, { Router, Review, Clock }) => {
    const { path: here } = Router.state;
    const id = openChange(here)?.id ?? "";
    const change = db.changes.get(id);
    if (!change) return null;
    const { state: s, actions: a } = Review;
    const { files, commits, threads, read, hands, card, onScroll, currentOf } = readingOf(here, change, db, Clock.state.now, Review, Router, s.commits);
    const picked = commits.filter((commit) => s.commits.includes(commit.id)).length;
    const words = s.find.trim().toLowerCase();
    const wanted = inOrder(files.filter(({ path }) => (!s.commented || threads.has(path)) && !(s.hide && read.has(path))));
    let y = 0;
    const cards = wanted.map((file) => {
      const made = card(file, y);
      const from = y;
      y += made.height + APART;
      return { file, y: from, props: made.props };
    });
    const tops = cards.map(({ file, y }) => ({ path: file.path, y }));
    const current = currentOf(tops);
    const now = Math.max(0, wanted.findIndex(({ path }) => path === current));
    const first = Math.max(0, Math.min(now - 7, wanted.length - TICKS));
    const said = [...threads.values()].reduce((sum, list) => sum + list.length, 0);
    return (
      <Stack direction="row" gap="none" height="fill" width="fill">
        {!s.files && <Ticks names={wanted.slice(first, first + TICKS).map(({ path }) => path)} now={now - first} onPick={(index) => hands.goTo({ path: wanted[first + index]!.path, line: 0 })} />}
        <Stack gap={12} height="fill" width="fill">
          <Surface color="surfaceLow" radius="md" padding={{ x: "sm", y: "none" }} label="Diff tools">
            <Stack
              direction="row"
              gap={6}
              align="center"
              minHeight={34}
              end={
                <Stack direction="row" gap={6} align="center">
                  {s.commented ? <Pill label="Files with comments" icon="close" on onPress={() => a.flip({ what: "commented" })} /> : <Pill label="Comments" icon="comment" count={said} bare onPress={() => a.flip({ what: "commented" })} />}
                  <Tool id="menu-settings" label="View settings" icon="display" onPress={() => a.show({ panel: "settings" })} />
                </Stack>
              }
            >
              <Pill label="Files" icon="tree" count={wanted.length === files.length ? files.length : `${wanted.length} of ${files.length}`} on={s.files} bare onPress={() => a.flip({ what: "files" })} />
              {commits.length > 0 && <Pill id="menu-commits" label="Commits" icon="commit" count={picked ? `${picked} of ${commits.length}` : commits.length} on={s.panel === "commits"} bare onPress={() => a.show({ panel: "commits" })} />}
            </Stack>
          </Surface>
          <Stack direction="row" gap={12} height="fill">
            {s.files && (
              <Stack width="fill" maxWidth={268} height="fill" gap="sm" label="Files">
                <Input label="Filter files" placeholder="Filter files…" width="fill" value={s.find} onChange={(find) => a.find({ find })} />
                <Scroll label="File list" height="fill" gap="none">
                  <Files
                    files={wanted.filter(({ path }) => path.toLowerCase().includes(words))}
                    current={current}
                    flat={s.flat}
                    grouped={!s.ungrouped}
                    counts={s.counts}
                    isOpen={(id) => s.open[id] ?? true}
                    onToggle={(id, open) => a.toggle({ id, open })}
                    onPick={(path) => a.pickFile({ path })}
                  />
                </Scroll>
              </Stack>
            )}
            <Scroll label="Changed files" height="fill" width="fill" gap="none" onScroll={onScroll(tops)}>
              <Stack gap="md" minHeight={y + 40}>
                {cards.map(({ file, props }) => <FileCard key={cardId(file.path)} {...props} />)}
                {cards.length === 0 && <Text color="muted">{change.diff ? "No files to show" : change.unread ? "Opening…" : "The hub has no diff for this change."}</Text>}
              </Stack>
            </Scroll>
          </Stack>
        </Stack>
      </Stack>
    );
  },
});
