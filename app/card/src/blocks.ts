// What a card shows. The hub makes these from what it knows, or from what an agent asked for with `show_view`.
import type { Look, Tone } from "../../src/components/words";

/** `say` writes to the chat as the person. `open` goes to a page of Vein. */
export interface Act {
  label: string;
  does: "say" | "open";
  /** The message, or the address. */
  what: string;
  main?: boolean;
}
export interface Row {
  title: string;
  detail: string;
  look: Look;
  /** What went wrong, in full. */
  log?: string;
  acts: Act[];
}
export interface FileOf {
  path: string;
  added: number;
  removed: number;
  isNew: boolean;
  isGone: boolean;
}
export type Block =
  | { kind: "text"; text: string }
  | { kind: "facts"; items: { label: string; value: string; tone?: Tone }[] }
  | { kind: "table"; columns: string[]; rows: string[][] }
  | { kind: "bars"; title: string; items: { label: string; value: number; says: string }[] }
  | { kind: "rows"; title: string; items: Row[]; more: number }
  /** The code of a file only comes when someone opens it. */
  | { kind: "files"; change: string; items: FileOf[]; more: number }
  | { kind: "question"; question: string; context: string; options: { label: string; consequence: string; act?: Act }[]; recommended: number; answer: string }
  | { kind: "acts"; items: Act[] };

export interface Card {
  title: string;
  detail: string;
  look?: Look;
  /** Where the rest is, in Vein. */
  link: string;
  blocks: Block[];
  /** The tool that gives this card as it is now. */
  again: { name: string; arguments: Record<string, unknown> };
  /** Something in it can still change by itself. */
  live: boolean;
}
