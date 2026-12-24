// The colors of code. Doomed's code package reads it, and the colors are Linear's.
import { highlighter } from "@doomed/code";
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
import { ink } from "../tokens";
import type { FilePatch, Line } from "./patch";

/** Files that are read as another language, by how their names end. */
const READ_AS: Record<string, string> = { js: "tsx", mjs: "tsx", cjs: "tsx", jsx: "tsx", json: "jsonc", mdx: "md", lock: "jsonc", gitignore: "toml" };

const INK = {
  text: ink.codeText, comment: ink.codeComment, string: ink.codeString, keyword: ink.codeKeyword, module: ink.codeModule,
  property: ink.codeProperty, type: ink.codeType, constant: ink.codeConstant, call: ink.codeCall, regex: ink.codeRegex,
};
type Ink = keyof typeof INK;
/** Words in these aren't names. */
const PROSE = new Set<Token[2]>([INK.comment, INK.string, INK.regex]);
/** Where it starts in the line, what it says, and its color. */
export type Token = readonly [at: number, text: string, color: (typeof INK)[Ink]];

/** What the languages call the parts of code. The longest name that fits a part decides. */
const SCOPES: Record<Exclude<Ink, "text">, string[]> = {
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
const code = highlighter([css, go, html, jsonc, markdown, python, rust, shell, sql, toml, tsx, typescript, yaml], {
  scopes: SCOPES,
  plain: ["source", "keyword.operator", "storage.type.function.arrow", "punctuation", "meta.template.expression"],
});

const known = new WeakMap<FilePatch, Map<Line, Token[]>>();

/** The colors of each line of a file. Old and new lines are read apart, because each side is its own file. */
export function colorsOf(file: FilePatch): Map<Line, Token[]> {
  const before = known.get(file);
  if (before) return before;
  const colors = new Map<Line, Token[]>();
  const as = READ_AS[file.path.slice(file.path.lastIndexOf(".") + 1).toLowerCase()];
  const isScript = /\.[cm]?[jt]sx?$/.test(file.path);
  const read = (lines: readonly Line[]) => {
    const runs = code.lines(as ? `code.${as}` : file.path, lines.map(({ text }) => text).join("\n"));
    lines.forEach((line, index) => {
      let at = 0;
      colors.set(line, runs[index]!.flatMap(({ text: content, color: name }) => {
        const color = INK[name ?? "text"];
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
