import { Stack, app } from "doomed";
import { Talk } from "./agent";
import { Agents } from "./agents";
import { Change } from "./change";
import { Changes } from "./changes";
import { Clock } from "./clock";
import { Code } from "./code";
import { Diff } from "./diff";
import { Guide } from "./guide";
import { Inbox } from "./inbox";
import { Overview } from "./overview";
import { Panels } from "./panels";
import { Review } from "./review";
import { Router } from "./router";
import { Shell } from "./shell";
import { sync } from "./sync";
import { Task } from "./task";
import { Tasks } from "./tasks";

export default app({
  title: "Vein",
  sync,
  features: [Router, Clock, Shell, Inbox, Tasks, Task, Review, Changes, Change, Overview, Guide, Diff, Talk, Panels, Code, Agents],
  view: () => (
    <Stack height="fill" gap="none">
      <Shell />
      <Panels />
    </Stack>
  ),
});
