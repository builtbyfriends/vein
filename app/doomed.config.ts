import { defineConfig } from "doomed";
import { design } from "./src/tokens";

// Baked in at build time, so set it before `doomed web` or `doomed dmg` when the hub isn't on this computer.
const hub = (process.env.VEIN_HUB_URL ?? "http://127.0.0.1:4300").replace(/\/+$/, "");

export default defineConfig({
  id: "dev.buildwithfriends.vein",
  name: "Vein",
  version: "0.1.0",
  entry: "src/app.tsx",
  window: { width: 1240, height: 820 },
  design,
  sync: { url: `${hub}/sync` },
});
