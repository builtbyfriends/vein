# Vein app

- `src/` is the Doomed app. Read `node_modules/doomed/AGENTS.md` before you change it.
- `src/sync.ts` is the data that the hub and the app share. People only write through its mutators.
- `hub/` is the server. `gate.ts` decides what gets to a `vein-server`, and every change to it needs a test in `hub.test.ts`.
- `demo/engine.ts` stands in for `vein-server`. Change it only to match what `../server` does.
- Vein's own words, such as "quarantined" and "bundle", don't show in the app. `src/components/words.ts` has the ones that do.
- Run `bun run check` before you land.
