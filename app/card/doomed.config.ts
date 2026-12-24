import { defineConfig } from "doomed";
import { design } from "../src/tokens";

export default defineConfig({
  id: "dev.buildwithfriends.vein.card",
  name: "Vein card",
  version: "0.1.0",
  entry: "src/app.tsx",
  window: { width: 560, height: 720 },
  design,
});
