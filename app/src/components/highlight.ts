// The colors of code. Shiki reads the code, as it does for Pierre's diffs, and the colors are Linear's.
import { getFiletypeFromFileName } from "@pierre/diffs";
import { createHighlighterCoreSync, type HighlighterCore } from "@shikijs/core";
import { createJavaScriptRawEngine } from "@shikijs/engine-javascript/raw";
import css from "@shikijs/langs-precompiled/css";
import go from "@shikijs/langs-precompiled/go";
import html from "@shikijs/langs-precompiled/html";
import jsonc from "@shikijs/langs-precompiled/jsonc";
import markdown from "@shikijs/langs-precompiled/markdown";
import python from "@shikijs/langs-precompiled/python";
import rust from "@shikijs/langs-precompiled/rust";
import shell from "@shikijs/langs-precompiled/shellscript";
import sql from "@shikijs/langs-precompiled/sql";
import toml from "@shikijs/langs-precompiled/toml";
import tsx from "@shikijs/langs-precompiled/tsx";
import typescript from "@shikijs/langs-precompiled/typescript";
import yaml from "@shikijs/langs-precompiled/yaml";
import type { CanvasColor } from "doomed";
import type { FilePatch, Line } from "./patch";

const LANGUAGES = [css, go, html, jsonc, markdown, python, rust, shell, sql, toml, tsx, typescript, yaml];
/** Files that are read as another language. */
const READ_AS: Record<string, string> = { javascript: "tsx", jsx: "tsx", json: "jsonc", mdx: "markdown", lock: "jsonc", gitignore: "toml" };

/** Names in the `code` palette of `tokens.ts`, which has other colors for them than the rest of the app. */
const INK = {
  text: "text", comment: "muted", string: "warning", keyword: "accent", module: "contrast", property: "borderStrong", type: "border", constant: "info", call: "success", regex: "danger",
} as const satisfies Record<string, CanvasColor>;
type Ink = keyof typeof INK;
/** Words in these aren't names. */
const PROSE = new Set<string>([INK.comment, INK.string, INK.regex]);
/** Where it starts in the line, what it says, and its color. */
export type Token = readonly [at: number, text: string, color: (typeof INK)[Ink]];

/** What the languages call the parts of code. The longest name that fits a part decides. */
const SCOPES: Record<Ink, string[]> = {
  text: ["source", "keyword.operator", "storage.type.function.arrow", "punctuation", "meta.template.expression"],
  comment: ["comment", "punctuation.definition.comment"],
  string: ["string", "constant.numeric", "constant.character", "punctuation.definition.string", "markup.inline.raw", "markup.fenced_code"],
  keyword: ["keyword", "storage", "keyword.operator.new", "keyword.operator.expression", "punctuation.definition.template-expression", "entity.name.tag", "markup.bold"],
  module: ["keyword.control.import", "keyword.control.export", "keyword.control.from"],
  property: ["variable.other.property", "variable.other.object.property", "variable.other.readwrite.alias", "variable.parameter", "meta.object-literal.key", "variable.object.property", "support.type.property-name", "entity.other.attribute-name", "entity.name.tag.yaml", "support.variable.property"],
  type: ["entity.name.type", "entity.other.inherited-class", "support.type", "support.class", "constant.language", "variable.language.this", "markup.underline.link"],
  constant: ["variable.other.constant", "support.constant", "variable.other.normal.shell", "markup.heading", "entity.name.section", "punctuation.definition.heading"],
  call: ["entity.name.function", "support.function"],
  regex: ["string.regexp"],
};
/** Shiki only gives back colors, so each of these stands for a name in `INK`. */
const INKS = Object.keys(SCOPES) as Ink[];
const markerOf = (ink: Ink) => `#0000${String(INKS.indexOf(ink) + 10)}`;
const inkOf = new Map(INKS.map((ink) => [markerOf(ink), INK[ink]]));
const THEME = {
  name: "vein",
  type: "dark" as const,
  fg: markerOf("text"),
  bg: "#000000",
  settings: [{ settings: { foreground: markerOf("text") } }, ...INKS.map((ink) => ({ scope: SCOPES[ink], settings: { foreground: markerOf(ink) } }))],
};
/** Finding the colors of longer lines stops the app for too long. */
const LONGEST = 1000;

let shiki: HighlighterCore | undefined;
/** Not made before some code shows, because that takes a while. */
const reader = () => (shiki ??= createHighlighterCoreSync({ themes: [THEME], langs: LANGUAGES, engine: createJavaScriptRawEngine() }));

function languageOf(path: string): string | undefined {
  const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  const names = [getFiletypeFromFileName(path), extension].map((name) => READ_AS[name] ?? name);
  return names.find((name) => reader().getLoadedLanguages().includes(name));
}

const known = new WeakMap<FilePatch, Map<Line, Token[]>>();

/** The colors of each line of a file. Old and new lines are read apart, because each side is its own file. */
export function colorsOf(file: FilePatch): Map<Line, Token[]> {
  const before = known.get(file);
  if (before) return before;
  const colors = new Map<Line, Token[]>();
  const lang = languageOf(file.path);
  const isScript = /\.[cm]?[jt]sx?$/.test(file.path);
  const read = (lines: readonly Line[]) => {
    if (!lang) return lines.forEach((line) => colors.set(line, [[0, line.text, INK.text]]));
    const tokens = reader().codeToTokensBase(lines.map(({ text }) => text).join("\n"), { lang, theme: THEME.name, tokenizeMaxLineLength: LONGEST });
    lines.forEach((line, index) => {
      let at = 0;
      colors.set(line, tokens[index]!.flatMap(({ content, color: marker }) => {
        const color = inkOf.get(marker ?? "") ?? INK.text;
        // Shiki joins words of one color, but each name has to be on its own to lead to its definition.
        const words = isScript && !PROSE.has(color) ? content.match(/[\w$]+|[^\w$]+/g)! : [content];
        return words.map((text): Token => {
          at += text.length;
          return [at - text.length, text, color];
        });
      }));
    });
  };
  for (const { lines } of file.hunks) {
    if (lines.some(({ kind }) => kind === "drop")) read(lines.filter(({ kind }) => kind !== "add"));
    read(lines.filter(({ kind }) => kind !== "drop"));
  }
  known.set(file, colors);
  return colors;
}
