// What Vein shows inside of a coding tool. It only knows what the tool gives it, and `bridge.ts` does the talking.
import { Icon, Stack, Surface, Text, type Node, choice, feature, list, map, number, record, text } from "doomed";
import { Tool } from "../../src/components/bits";
import { Mark } from "../../src/components/marks";
import { line } from "../../src/components/words";
import type { Card as Shown } from "./blocks";
import { BlockView } from "./views";

/** For a file of a change. */
export const keyOf = (change: string, path: string) => `${change}:${path}`;
const filesIn = (json: string) => (json ? JSON.stringify((JSON.parse(json) as Shown).blocks.filter(({ kind }) => kind === "files")) : "");

/** As high as the button at the end of the title. */
const TITLE = 28;

const Sheet = ({ label, children }: { label: string; children?: Node }) => (
  <Surface label={label} color="surfaceLow" border="none" radius="none" padding="md"><Stack gap="md">{children}</Stack></Surface>
);

export const Card = feature("card", {
  state: {
    /** The card as the hub sent it. */
    json: text(),
    problem: text(),
    open: list(text()),
    code: map(text()),
    /** What happened to a message for the chat. */
    said: map(choice(["sending", "sent", "copied", "lost"])),
    /** What the bridge has to do. `n` is one more than the last. */
    out: list(record({ n: number(), does: choice(["say", "read"]), what: text(), path: text() })),
  },
  actions: {
    show: {
      input: { json: text() },
      run: (s, { json }) => {
        // Code that was read before can be out of date.
        if (filesIn(s.json) !== filesIn(json)) {
          s.open = [];
          s.code = {};
        }
        s.json = json;
        s.problem = "";
      },
    },
    fail: {
      input: { problem: text() },
      run: (s, { problem }) => {
        s.problem = problem;
      },
    },
    theme: { input: { theme: choice(["system", "light", "dark"]) }, run: (_s, { theme }, { ui }) => ui.setTheme(theme) },
    toggle: {
      input: { key: text() },
      run: (s, { key }) => {
        s.open = s.open.includes(key) ? s.open.filter((one) => one !== key) : [...s.open, key];
      },
    },
    file: {
      input: { change: text(), path: text() },
      run: (s, { change, path }) => {
        const key = keyOf(change, path);
        const isOpen = s.open.includes(key);
        s.open = isOpen ? s.open.filter((one) => one !== key) : [...s.open, key];
        if (!isOpen && s.code[key] === undefined) s.out = [...s.out.slice(-9), { n: (s.out.at(-1)?.n ?? 0) + 1, does: "read", what: change, path }];
      },
    },
    code: {
      input: { change: text(), path: text(), diff: text() },
      run: (s, { change, path, diff }) => {
        s.code[keyOf(change, path)] = diff;
      },
    },
    say: {
      input: { what: text() },
      run: (s, { what }) => {
        if (s.said[what] === "sending") return;
        s.said[what] = "sending";
        s.out = [...s.out.slice(-9), { n: (s.out.at(-1)?.n ?? 0) + 1, does: "say", what, path: "" }];
      },
    },
    told: {
      input: { what: text(), how: choice(["sent", "copied", "lost"]) },
      run: (s, { what, how }) => {
        s.said[what] = how;
      },
    },
    visit: { input: { url: text() }, run: (_s, { url }, { ui }) => ui.openUrl(url) },
  },
  view: (s, a) => {
    if (!s.json) return <Sheet label="Vein"><Text size="sm" color="muted">{s.problem || "Loading…"}</Text></Sheet>;
    const { title, detail, look, link, blocks } = JSON.parse(s.json) as Shown;
    return (
      <Sheet label={title}>
        <Stack direction="row" gap="sm">
          {/* The icons are level with the title, and not with both lines. */}
          {look && <Stack direction="row" align="center" minHeight={TITLE}><Mark look={look} /></Stack>}
          <Stack gap="none" width="fill">
            <Stack direction="row" gap="sm" align="center" minHeight={TITLE} end={<Tool label="Open in Vein" icon="link" onPress={() => a.visit({ url: link })} />}>
              <Stack width="fill"><Text role="heading" weight="medium" truncate>{title}</Text></Stack>
            </Stack>
            <Text size="sm" color="muted" truncate>{line(look?.label, detail)}</Text>
          </Stack>
        </Stack>
        {s.problem && (
          <Stack direction="row" gap="sm" align="center">
            <Icon name="warning" color="warning" />
            <Text size="sm" color="muted">{s.problem}</Text>
          </Stack>
        )}
        {blocks.map((block, index) => (
          <BlockView
            key={index}
            id={String(index)}
            block={block}
            open={s.open}
            code={s.code}
            said={s.said}
            onAct={({ does, what }) => (does === "say" ? a.say({ what }) : a.visit({ url: what }))}
            onToggle={(key) => a.toggle({ key })}
            onFile={(change, path) => a.file({ change, path })}
          />
        ))}
      </Sheet>
    );
  },
});
