// The colors of code. It goes by how a word looks and not by what it means, which is right nearly always.
import type { CanvasColor } from "doomed";
import type { FilePatch, Line } from "./patch";

/** Names in the `code` palette of `tokens.ts`, which has other colors for them than the rest of the app. */
export const INK = {
  text: "text", comment: "muted", string: "warning", keyword: "accent", module: "contrast", property: "borderStrong", type: "border", constant: "info", call: "success", regex: "danger",
} as const satisfies Record<string, CanvasColor>;
type Ink = (typeof INK)[keyof typeof INK];
/** Where it starts in the line, what it says, and its color. */
export type Token = readonly [at: number, text: string, color: Ink];

const KEYWORDS = new Set("as async await break case catch class const continue default delete do else enum extends finally for function if implements in instanceof interface is keyof let new of private protected public readonly return satisfies static super switch throw try type typeof var void while yield".split(" "));
const MODULE = new Set(["import", "export", "from"]);
const TYPES = new Set(["string", "number", "boolean", "unknown", "any", "never", "object", "undefined", "null", "true", "false", "this"]);
const CODE = /\/\/.*|\/\*.*?(?:\*\/|$)|"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|`|[A-Za-z_$][\w$]*|\d[\w.]*|\/(?![*/ ])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+\/[a-z]*|[{}]|\s+|./g;

type Mode = "code" | "comment" | "template";
interface State {
  mode: Mode;
  /** For each `${` that is open, how many braces are open in it. */
  depths: number[];
  /** Whether these are the names between `import` and `from`. */
  imports?: boolean;
}

/** Reads one line, and leaves `state` as the next one needs it. */
function script(text: string, state: State, params: ReadonlySet<string>, out: Token[]): void {
  let at = 0;
  let before = "";
  const put = (length: number, color: Ink) => {
    out.push([at, text.slice(at, at + length), color]);
    at += length;
  };
  while (at < text.length) {
    if (state.mode === "comment") {
      const end = text.indexOf("*/", at);
      if (end >= 0) state.mode = "code";
      put((end < 0 ? text.length : end + 2) - at, INK.comment);
      continue;
    }
    if (state.mode === "template") {
      const rest = text.slice(at).match(/^(?:\\.|\$(?!\{)|[^`\\$])*/)![0].length;
      if (rest) put(rest, INK.string);
      if (at >= text.length) return;
      if (text[at] === "`") {
        state.mode = "code";
        put(1, INK.string);
      } else if (text.startsWith("${", at)) {
        state.mode = "code";
        state.depths.push(0);
        put(2, INK.keyword);
      } else put(1, INK.string);
      before = "`";
      continue;
    }
    CODE.lastIndex = at;
    let word = CODE.exec(text)![0];
    // After a name or a number, a slash divides.
    if (word.length > 1 && word[0] === "/" && !/^\/[/*]/.test(word) && /[\w)\]]$/.test(before)) word = "/";
    if (word === "`") state.mode = "template";
    if (word.startsWith("/*") && !word.endsWith("*/")) state.mode = "comment";
    if (word === "{" && state.depths.length) state.depths[state.depths.length - 1]!++;
    if (word === "}" && state.depths.length && state.depths[state.depths.length - 1]!-- === 0) {
      state.depths.pop();
      state.mode = "template";
      put(1, INK.keyword);
      continue;
    }
    const after = text.slice(at + word.length);
    if (word === "import" && before !== "." && !/^\s*[(.]/.test(after)) state.imports = true;
    else if (word === "from" || /^["';]/.test(word)) state.imports = false;
    const color = colorOf(word, before, after, params);
    put(word.length, state.imports && color === INK.text && /^[\w$]/.test(word) ? INK.property : color);
    if (word.trim()) before = word;
  }
}

function colorOf(word: string, before: string, after: string, params: ReadonlySet<string>): Ink {
  const first = word[0]!;
  if (first === "/" && word.length > 1) return word[1] === "/" || word[1] === "*" ? INK.comment : INK.regex;
  if (first === '"' || first === "'" || first === "`" || /\d/.test(first)) return INK.string;
  if (!/[A-Za-z_$]/.test(first)) return INK.text;
  if (before !== "." && !/^\??:/.test(after)) {
    if (MODULE.has(word)) return INK.module;
    if (KEYWORDS.has(word)) return INK.keyword;
    if (TYPES.has(word)) return INK.type;
  }
  if (/^[A-Z][A-Z\d_]+$/.test(word)) return INK.constant;
  if (/^[A-Z]/.test(word)) return INK.type;
  if (/^\s*\(/.test(after) || before === "function") return INK.call;
  if (/^(const|let|var)$/.test(before)) return INK.constant;
  if (before === "." || /^\??:/.test(after) || params.has(word)) return INK.property;
  return INK.text;
}

function other(path: string, text: string, out: Token[]): void {
  const rules: [RegExp, Ink][] = /\.mdx?$/.test(path)
    ? [[/^#+ .*/g, INK.constant], [/`[^`]*`/g, INK.string], [/\*\*[^*]+\*\*/g, INK.property], [/\[[^\]]*\]\([^)]*\)/g, INK.type]]
    : /\.(sh|ya?ml|toml|gitignore|py|rb)$/.test(path)
      ? [[/(^|\s)#.*/g, INK.comment], [/"[^"]*"|'[^']*'/g, INK.string], [/^\s*[\w.-]+(?=:)/g, INK.property], [/\$\{?\w+\}?/g, INK.constant], [/\b(if|then|fi|else|for|do|done|exit|export|set|def|return|import)\b/g, INK.keyword]]
      : /\.sql$/.test(path)
        ? [[/--.*/g, INK.comment], [/'[^']*'/g, INK.string], [/\b[A-Z]{2,}\b/g, INK.keyword]]
        : [];
  let left: [number, string][] = [[0, text]];
  for (const [rule, color] of rules) {
    left = left.flatMap(([at, part]) => {
      const rest: [number, string][] = [];
      let from = 0;
      for (const found of part.matchAll(rule)) {
        rest.push([at + from, part.slice(from, found.index)]);
        out.push([at + found.index, found[0], color]);
        from = found.index + found[0].length;
      }
      return [...rest, [at + from, part.slice(from)]];
    });
  }
  for (const [at, part] of left) if (part) out.push([at, part, INK.text]);
}

const known = new WeakMap<FilePatch, Map<Line, Token[]>>();

/** The colors of each line of a file. Old and new lines are read apart, because each side is its own file. */
export function colorsOf(file: FilePatch): Map<Line, Token[]> {
  const before = known.get(file);
  if (before) return before;
  const colors = new Map<Line, Token[]>();
  const isScript = /\.([cm]?[jt]sx?|jsonc?|css|lock)$/.test(file.path);
  const params = new Set<string>();
  if (isScript) for (const { lines } of file.hunks) for (const { text } of lines) for (const [, name] of text.matchAll(/[(,{]\s*([a-z]\w*)\??:/g)) params.add(name!);
  for (const { lines } of file.hunks) {
    const sides: Record<"old" | "now", State> = { old: { mode: "code", depths: [] }, now: { mode: "code", depths: [] } };
    for (const line of lines) {
      const out: Token[] = [];
      if (isScript) {
        script(line.text, line.kind === "drop" ? sides.old : sides.now, params, out);
        if (line.kind === "same") sides.old = { ...sides.now, depths: [...sides.now.depths] };
      } else other(file.path, line.text, out);
      colors.set(line, out);
    }
  }
  known.set(file, colors);
  return colors;
}
