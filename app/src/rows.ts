// Names for what `sync.ts` and other features look like from the outside, for the files that no feature owns.
import type { Feature, Infer, SyncDbView } from "doomed";
import type { sync } from "./sync";

export type Db = SyncDbView<typeof sync>;
type Row<Name extends "changes" | "findings" | "notes"> = NonNullable<ReturnType<Db[Name]["get"]>>;
export type Change = Row<"changes">;

export type Used<One> = One extends Feature<infer State, any, infer Inputs>
  ? { state: Infer<State>; actions: { [Name in keyof Inputs]: (input: Infer<Inputs[Name]>) => void } }
  : never;
