// The first page of a change: what its agent wrote, how it stands, and which files it touches.
import { Icon, Menu, Press, Scroll, Stack, Surface, Text, feature, type Node } from "doomed";
import { Clock } from "./clock";
import { ChangeIcon, Caret, Count, Face, FileRow } from "./components/bits";
import { Title } from "./components/head";
import { Mark } from "./components/marks";
import { GROUPS, groupOf, sumOf } from "./components/patch";
import { Plain, Prose } from "./components/prose";
import { Timeline } from "./components/timeline";
import { took, type Look } from "./components/words";
import { factsOf } from "./facts";
import { taskItems } from "./menus";
import { readingOf } from "./reading";
import { openChange, Review } from "./review";
import { Router } from "./router";
import { sync } from "./sync";

function Fact({ look, label, end, inset }: { key?: string; look?: Look; label: string; end?: string; inset?: Node }) {
  return (
    <Stack direction="row" gap="sm" align="center" minHeight={22}>
      {inset}
      {look && <Mark look={look} />}
      <Stack width="fill"><Text size="sm" truncate>{label}</Text></Stack>
      {end && <Text size="sm" color="muted" truncate>{end}</Text>}
    </Stack>
  );
}
const Heading = ({ children }: { children: string }) => <Text size="sm" color="muted">{children}</Text>;

export const Overview = feature("overview", {
  sync,
  uses: { Router, Review, Clock },
  state: {},
  actions: {},
  view: (_s, _a, db, { Router, Review, Clock }) => {
    const { path } = Router.state;
    const id = openChange(path)?.id ?? "";
    const change = db.changes.get(id);
    if (!change) return null;
    const { now } = Clock.state;
    const facts = factsOf(change, db);
    const { files, hands } = readingOf(path, change, db, now, Review, Router);
    const task = db.tasks.get(change.taskId);
    const failed = facts.checks.findLast(({ exitCode, log }) => exitCode !== 0 && log);
    const events = db.events.by("byChange", id).toSorted((one, other) => one.at - other.at).map((event) => ({ ...event, body: event.body === change.title ? "" : event.body }));
    const isOpen = (part: string) => Review.state.open[`${part}:${id}`] ?? false;
    const fold = (part: string, label: string, content: () => Node) => (
      <Stack gap="md">
        <Stack>
          <Press label={label} variant="ghost" compact a11y={{ role: "button", expanded: isOpen(part) }} onPress={() => Review.actions.toggle({ id: `${part}:${id}`, open: !isOpen(part) })}>
            <Stack direction="row" gap="sm" align="center"><Text weight="medium">{label}</Text><Caret open={isOpen(part)} /></Stack>
          </Press>
        </Stack>
        {isOpen(part) && content()}
      </Stack>
    );
    /** The chat is beside this page, and leaves less room. */
    const hasChat = Review.state.agent;
    return (
      <Scroll label="Overview" height="fill" width="fill">
        <Stack align="center">
          <Surface color="surface" border="none" radius="none" padding={{ x: hasChat ? "sm" : "lg", y: 18 }} width="fill" maxWidth={1222}>
            <Stack direction="row" gap={hasChat ? "lg" : 50}>
              <Stack width="fill" gap="md" label="Description">
                <Title title={change.title} agent={change.agent} trunk={db.repos.get(change.repo)?.trunk ?? "main"} from={change.branch || change.commitSha.slice(0, 7)} />
                <Surface color="surface" radius="md" padding="sm" label="Task">
                  <Stack direction="row" gap="sm" align="center">
                    <Stack width="fill">
                      {task ? <Stack><Press label={task.title} variant="ghost" compact onPress={() => Router.actions.push({ path: `/tasks/${task.id}` })}><Text size="sm" truncate>{task.title}</Text></Press></Stack> : <Text size="sm" color="muted" truncate>No linked task</Text>}
                    </Stack>
                    {!task && (
                      <Stack><Press label="Create a task" variant="ghost" compact onPress={() => Review.actions.makeTask({ changeId: id })}><Stack direction="row" gap="sm" align="center"><Icon name="spark" color="muted" /><Text size="sm" color="muted" truncate>Create</Text></Stack></Press></Stack>
                    )}
                    <Menu id="link-task" label="Tasks to link" triggerLabel="Link a task" placement="bottom-end" items={taskItems(change, db, Review)} trigger={<Stack direction="row" gap="sm" align="center"><Icon name="plus" color="muted" /><Text size="sm" color="muted" truncate>{task ? "Change" : "Link"}</Text></Stack>} />
                  </Stack>
                </Surface>
                {failed && change.state !== "verified" && <Stack gap="sm"><Text weight="medium">{`${failed.name} failed`}</Text><Plain label={`${failed.name} output`}>{failed.log.trim()}</Plain></Stack>}
                <Prose onFile={(path) => hands.goTo({ path, line: 0 })}>{change.body || facts.status.detail}</Prose>
                {change.transcript && fold("talk", "The conversation behind it", () => <Plain label="Conversation">{change.transcript}</Plain>)}
                {events.length > 0 && fold("events", "History", () => <Timeline label="Change history" entries={events} now={now} />)}
              </Stack>
              <Stack width="fill" maxWidth={292} gap="lg" label="Facts">
                <Stack gap={10}><Heading>Status</Heading><Fact inset={<ChangeIcon tone={facts.status.tone} />} label={facts.status.label} /></Stack>
                <Stack gap={10}>
                  <Heading>Reviewers</Heading>
                  <Fact look={facts.person} label="You" end={facts.person.label} />
                  <Fact look={facts.findings} label="Agents" end={facts.findings.label} />
                  {facts.reviewers.map((name) => <Fact key={name} label={name} inset={<Stack width="fill" maxWidth={42} align="end"><Face name={name} person={false} /></Stack>} />)}
                </Stack>
                <Stack gap={10}>
                  <Heading>Changes</Heading>
                  <Fact look={facts.checked} label="Checks" end={facts.checked.label} />
                  {facts.checks.map((check) => <Fact key={check.id} label={check.name} end={took(check.durationMs)} inset={<Stack width="fill" maxWidth={42} align="end"><Mark look={check.exitCode === 0 ? { label: "Passed", tone: "success", shape: "done" } : { label: "Failed", tone: "danger", shape: "off" }} /></Stack>} />)}
                  <Fact look={facts.branch} label="Branch" end={facts.branch.label} />
                </Stack>
                <Stack gap={6} label="Files changed">
                  <Heading>Files changed</Heading>
                  {GROUPS.map((group) => {
                    const some = files.filter(({ path }) => groupOf(path) === group);
                    if (some.length === 0) return null;
                    const open = isOpen(group);
                    return (
                      <Stack key={group} gap="none">
                        <Press label={group} variant="ghost" compact width="fill" a11y={{ role: "button", expanded: open }} onPress={() => Review.actions.toggle({ id: `${group}:${id}`, open: !open })}>
                          <Stack direction="row" gap="sm" align="center" end={<Count {...sumOf(some)} />}>
                            <Text size="sm" truncate>{group}</Text>
                            <Text size="sm" color="muted" truncate>{String(some.length)}</Text>
                            <Caret open={open} />
                          </Stack>
                        </Press>
                        {open && some.map((file) => <FileRow key={file.path} file={file} on={false} onPress={() => hands.goTo({ path: file.path, line: 0 })} />)}
                      </Stack>
                    );
                  })}
                </Stack>
              </Stack>
            </Stack>
          </Surface>
        </Stack>
      </Scroll>
    );
  },
});
