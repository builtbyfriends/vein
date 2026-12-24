import { app } from "doomed";
import { Agents } from "./agents";
import { Change } from "./change";
import { Changes } from "./changes";
import { Clock } from "./clock";
import { Code } from "./code";
import { Inbox } from "./inbox";
import { Router } from "./router";
import { Shell } from "./shell";
import { sync } from "./sync";
import { Task } from "./task";
import { Tasks } from "./tasks";

export default app({
  title: "Vein",
  sync,
  features: [Router, Clock, Shell, Inbox, Tasks, Task, Changes, Change, Code, Agents],
  view: () => <Shell />,
});
