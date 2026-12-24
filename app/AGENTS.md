# Vein app

- `src/` is the Doomed app. Read `node_modules/doomed/AGENTS.md` before you change it.
- `src/sync.ts` is the data that the hub and the app share. People only write through its mutators.
- `hub/` is the server. `gate.ts` decides what gets to a `vein-server`, and every change to it needs a test in `hub.test.ts`.
- `hub/access.ts` decides who Cloudflare signed in. Someone at a window is the person, and a tool at `/mcp` is always an agent. Every change to it needs a test in `access.test.ts`.
- `card/` is a second, small Doomed app: what `/mcp` shows inside of coding tools. `hub/cards.ts` makes what it shows, and `card/bridge.ts` talks to the tool. A card has the agent's key, so it can never decide what only a person can.
- `demo/engine.ts` stands in for `vein-server`. Change it only to match what `../server` does.
- Vein's own words, such as "quarantined" and "bundle", don't show in the app. `src/components/words.ts` has the ones that do.
- Colors are names from `src/tokens.ts`, each with a light and a dark value. A number in a drawing only fits if it works in both.
- Everything runs on Bun alone: no `node:` imports, `npm`, or `npx`. `hub/files.ts` has what folders and paths need.
- Tests use `t.click` and `t.key`, not `t.press` or `t.type`, so that they fail when a person can't reach something. `test/person.ts` helps. After a click, `t.flushSync()` waits for the hub.
- `hub/app.test.ts` runs the app against the real hub and Git. The labels in `src/api.ts` have to match the ones that the hub writes.
- Run `bun run check` before you land.
