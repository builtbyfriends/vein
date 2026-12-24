// Names for what is in `sync.ts`, for the files that no feature owns.
import type { SyncDbView } from "doomed";
import type { sync } from "./sync";

export type Db = SyncDbView<typeof sync>;
type Row<Name extends "changes" | "findings" | "notes"> = NonNullable<ReturnType<Db[Name]["get"]>>;
export type Change = Row<"changes">;
