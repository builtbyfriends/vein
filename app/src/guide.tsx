// A change in the order that its agent suggests to read it: what each part is for, beside its files.
import { Press, Scroll, Stack, Surface, Text, feature } from "doomed";
import { Clock } from "./clock";
import { Check, FileRow, Room, Tool } from "./components/bits";
import { FileCard } from "./components/file";
import { Title } from "./components/head";
import { Mark } from "./components/marks";
import { Prose } from "./components/prose";
import { Ticks } from "./components/ticks";
import type { Look } from "./components/words";
import { factsOf } from "./facts";
import { APART, readingOf, START } from "./reading";
import { cardId, openChange, Review } from "./review";
import { Router } from "./router";
import { sync } from "./sync";

/** Under the last file, so that it can go to the top. */
const AFTER = 400;
const two = (number: number) => String(number).padStart(2, "0");

export const Guide = feature("guide", {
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
    const facts = factsOf(change, db);
    const { files, read, top, hands, card, onScroll, currentOf } = readingOf(here, change, db, Clock.state.now, Review, Router);
    const chapters = db.chapters.by("byChange", id).toSorted((one, other) => one.order - other.order);
    // In this page, a file in the list only scrolls to its card.
    const show = (path: string) => a.goTo({ path, line: 0, from: "", fromLine: 0 });

    // The title makes room for the files once they move.
    const atStart = top < START;
    let y = 0;
    const parts = chapters.map((chapter) => {
      const cards = chapter.files.flatMap((path) => {
        const file = files.find((one) => one.path === path);
        if (!file || (s.hide && read.has(path))) return [];
        const made = card(file, y);
        const from = y;
        y += made.height + APART;
        return [{ file, y: from, props: made.props }];
      });
      return { chapter, cards };
    });
    const tops = parts.flatMap(({ cards }) => cards.map(({ file, y }) => ({ path: file.path, y })));
    const current = currentOf(tops);
    const chip = (label: string, look: Look, onPress?: () => void) => (
      <Stack gap="xs">
        <Stack direction="row" gap="none"><Room width={6} /><Text size="sm" color="muted" truncate>{label}</Text></Stack>
        <Stack>
          <Press label={`${label}: ${look.label}`} variant="outline" radius="full" compact onPress={onPress ?? (() => {})}>
            <Stack direction="row" gap="xs" align="center"><Mark look={look} /><Text size="sm" truncate>{look.label}</Text></Stack>
          </Press>
        </Stack>
      </Stack>
    );
    const firstFinding = db.findings.by("byChange", id)[0];
    const now = Math.max(0, parts.findIndex(({ cards }) => cards.some(({ file }) => file.path === current)));
    const part = parts[now];
    if (!part) {
      return (
        <Surface color="surface" border="none" padding="md" radius="none" width="fill">
          <Stack gap="xs">
            <Text weight="medium">No guide yet</Text>
            <Text color="muted">{`${change.agent || "The agent"} can write one that says in which order to read this change. The Diff has all of it.`}</Text>
          </Stack>
        </Surface>
      );
    }
    const { chapter } = part;
    return (
      <Stack gap="none" height="fill" width="fill">
        {atStart && (
          <Stack key="title" gap="none">
            <Room height={18} />
            <Stack direction="row" gap="none">
              <Room width={30} />
              <Stack width="fill"><Title title={change.title} agent={change.agent} trunk={db.repos.get(change.repo)?.trunk ?? "main"} from={change.commitSha.slice(0, 7)} /></Stack>
              <Tool id="menu-guide" label="Guide actions" icon="more" onPress={() => a.menu({ id: "guide" })} />
              <Tool id="menu-settings" label="View settings" icon="display" onPress={() => a.menu({ id: "settings" })} />
              <Room width={8} />
            </Stack>
            <Room height={18} />
            <Stack direction="row" gap="none">
              <Room width={24} />
              <Stack direction="row" gap="sm" width="fill">
                {chip("Status", facts.status)}
                {chip("Reviewer", facts.person)}
                {chip("Agents", facts.findings, firstFinding && (() => hands.goTo({ path: firstFinding.path, line: firstFinding.line })))}
                {chip("Checks", facts.checked)}
                {chip("Branch", facts.branch)}
              </Stack>
            </Stack>
            <Room height={18} />
          </Stack>
        )}
        <Stack key="files" direction="row" gap="none" height="fill">
          <Ticks names={chapters.map(({ title }) => title)} now={now} onPick={(index) => parts[index]?.cards[0] && show(parts[index].cards[0].file.path)} />
          <Room width={8} />
          <Stack width="fill" maxWidth={376} height="fill" gap="none" label={chapter.title}>
            <Scroll label="Chapter" height="fill" gap="md">
              <Surface color="surface" border="none" padding="sm" radius="none">
                <Stack gap="md">
                  <Stack gap="xs">
                    <Text size="lg" role="heading">{chapter.title}</Text>
                    <Stack direction="row" gap="none" align="center">
                      <Text size="sm" truncate>{two(now + 1)}</Text>
                      <Text size="sm" color="muted" truncate>{`\u00a0/ ${two(chapters.length)}`}</Text>
                      <Room width={8} />
                      <Check label="Reviewed" name={`Reviewed ${chapter.title}`} on={read.has(chapter.id)} onPress={() => hands.read(chapter.id, !read.has(chapter.id))} />
                    </Stack>
                  </Stack>
                  <Prose onFile={show}>{chapter.text}</Prose>
                </Stack>
              </Surface>
              <Stack gap="none">{part.cards.map(({ file }) => <FileRow key={file.path} file={file} counts={s.counts} on={file.path === current} onPress={() => show(file.path)} />)}</Stack>
            </Scroll>
          </Stack>
          <Room width={8} />
          <Scroll label="Guide" height="fill" width="fill" gap="none" onScroll={onScroll(tops)}>
            <Stack gap="md">{parts.map(({ cards }, index) => <Stack key={index} gap="md">{cards.map(({ file, props }) => <FileCard key={cardId(file.path)} {...props} />)}</Stack>)}</Stack>
            <Room height={AFTER} />
          </Scroll>
          <Room width={8} />
        </Stack>
      </Stack>
    );
  },
});
