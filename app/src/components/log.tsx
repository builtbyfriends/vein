// The timeline itself: lines at the left, and what happened beside them. The main screen has it in full, and the page
// of a change has a narrow one.
import { Icon, Press, Stack, Surface, Text } from "doomed";
import type { History, Lane, LogRow } from "../lanes";
import { Face } from "./bits";
import { laneColor, Lines, linesWidth } from "./lines";

const ICONS: Record<LogRow["kind"], string> = { waiting: "change", now: "clock", started: "tree", pushed: "up", merged: "statusDone", ended: "close", said: "comment" };
export const NARROW_ROW = 28;
const ROW = 36;
const WAITING_ROW = 52;

const CLOCK = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const CALENDAR = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const timeOf = (at: number) => CLOCK.format(at).replace(/\s[AP]M/, "");
const dayOf = (at: number) => CALENDAR.format(at);
const lanesIn = ({ rows }: History) => [...new Set(rows.flatMap(({ lane }): Lane[] => (lane ? [lane] : [])))];
const labelOf = ({ said, title, more }: LogRow) => `${said}: ${title}${more > 0 ? `, and ${more} more` : ""}`;

function Chip({ lane }: { lane: Lane }) {
  return (
    <Stack maxWidth={220}>
      <Surface padding={{ x: 6, y: "none" }} radius="sm" color="control" border="none">
        <Text size="xs" color={laneColor(lane.color)} truncate>{lane.title}</Text>
      </Surface>
    </Stack>
  );
}

/** At the right of a row: who did it, and what it was. */
const After = ({ row: { more, who, kind, said } }: { row: LogRow }) => (
  <Stack direction="row" gap="md" align="center">
    <Text size="xs" color="muted" truncate>{more > 0 ? `+${more} more · ${who}` : who}</Text>
    <Stack direction="row" gap="xs" align="center" width="fill" maxWidth={92}>
      <Icon name={ICONS[kind]} size={12} color="muted" />
      <Text size="xs" color="muted" truncate>{said}</Text>
    </Stack>
  </Stack>
);

/** Who wants what, for something that waits for a person. */
function wants({ who, said, path }: LogRow, trunk: string): string {
  if (path === "/inbox") return `${who || "Vein"} asks you`;
  return said === "Answer" ? "Agents couldn't fix this" : said === "Look" ? `It broke ${trunk}` : said === "Ready" ? `${who || "Its agent"} merges this now` : `${who || "Someone"} wants to add this to ${trunk}`;
}

export function FullLog({ history, now, trunk, onOpen }: { history: History; now: number; trunk: string; onOpen: (path: string) => void }) {
  const { rows, older } = history;
  const lanes = lanesIn(history);
  const width = linesWidth(rows, 20);
  const nowAt = rows.findIndex(({ kind }) => kind === "now");
  const today = dayOf(now);
  const line = (row: LogRow, index: number, height: number) => (
    <Lines row={row} index={index} nowAt={nowAt} lanes={lanes} width={width} height={height} step={20} large isEnd={index === rows.length - 1 && older === 0} />
  );
  return (
    <Stack gap="none" label="Timeline">
      {rows.map((row, index) => {
        if (row.kind === "now") {
          return (
            <Stack key="now" direction="row" gap="sm" align="center" minHeight={ROW} backdrop={({ width: all, height }) => [{ points: [60 + width, height / 2, all, height / 2], stroke: 1.4, color: "info" }]}>
              <Stack width="fill" maxWidth={52} align="end"><Text size="xs" weight="medium" color="info" truncate>{now ? timeOf(now) : "Now"}</Text></Stack>
              {line(row, index, ROW)}
            </Stack>
          );
        }
        const day = dayOf(row.at);
        const isNewDay = day !== today && (index === 0 || dayOf(rows[index - 1]!.at) !== day || index === nowAt + 1);
        const isWaiting = row.kind === "waiting";
        const height = isWaiting ? WAITING_ROW : ROW;
        const isQuiet = row.kind === "started" || row.kind === "ended";
        return (
          <Stack key={row.id} direction="row" gap="sm" align="center" minHeight={height}>
            <Stack width="fill" maxWidth={52} align="end"><Text size="xs" color="muted" weight={isNewDay ? "medium" : undefined} truncate>{isNewDay ? day : timeOf(row.at)}</Text></Stack>
            {line(row, index, height)}
            <Press label={labelOf(row)} variant="ghost" compact width="fill" onPress={() => onOpen(row.path)}>
              {isWaiting ? (
                <Stack direction="row" gap="sm" align="center" end={<Surface color="info" border="none" radius="full" padding={{ x: "sm", y: 2 }}><Text size="xs" weight="medium">{row.said}</Text></Surface>}>
                  <Face name={row.who || "Vein"} person={false} />
                  <Stack gap="none" width="fill">
                    <Text size="sm" weight="medium" truncate>{row.title}</Text>
                    <Text size="xs" color="muted" truncate>{wants(row, trunk)}</Text>
                  </Stack>
                </Stack>
              ) : (
                <Stack direction="row" gap="sm" align="center" end={<After row={row} />}>
                  <Text size="sm" weight={row.kind === "merged" ? "medium" : undefined} color={isQuiet ? "muted" : undefined} truncate>{row.title}</Text>
                  {row.lane && row.lane.title !== row.title && <Chip lane={row.lane} />}
                </Stack>
              )}
            </Press>
          </Stack>
        );
      })}
    </Stack>
  );
}

/** Only lines and names. Without names, it is as narrow as its lines. */
export function NarrowLog({ history, aim, here, names, onOpen }: { history: History; aim?: string; here: string; names: boolean; onOpen: (path: string) => void }) {
  const { rows, older } = history;
  const lanes = lanesIn(history);
  const width = linesWidth(rows, 11);
  const nowAt = rows.findIndex(({ kind }) => kind === "now");
  return (
    <Stack gap="none" label="Branch lines">
      {rows.map((row, index) => {
        const lines = <Lines row={row} index={index} nowAt={nowAt} lanes={lanes} width={width} height={NARROW_ROW} step={11} aim={aim} isEnd={index === rows.length - 1 && older === 0} />;
        if (row.kind === "now") return <Stack key="now" direction="row" gap="xs" align="center" minHeight={NARROW_ROW}>{lines}{names && <Text size="xs" color="info" truncate>Now</Text>}</Stack>;
        const isHere = row.path === here;
        if (!names) return <Press key={row.id} label={labelOf(row)} variant="ghost" flush onPress={() => onOpen(row.path)}>{lines}</Press>;
        return (
          <Stack key={row.id} direction="row" gap="xs" align="center" minHeight={NARROW_ROW}>
            {lines}
            <Press label={labelOf(row)} variant="ghost" compact width="fill" selected={isHere} onPress={() => onOpen(row.path)}>
              <Text size="xs" color={isHere ? "text" : "muted"} truncate>{row.title}</Text>
            </Press>
          </Stack>
        );
      })}
    </Stack>
  );
}
