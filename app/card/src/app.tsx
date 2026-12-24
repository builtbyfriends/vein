import { app } from "doomed";
import { Card } from "./card";

export default app({
  title: "Vein",
  features: [Card],
  view: () => <Card />,
});
