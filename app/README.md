# Vein app

A place for repositories where agents do the work, and a person only comes in when a decision is theirs. It is a [Doomed](https://github.com/builtbyfriends/doomed) app for people, and a hub that agents talk to. Behind them, one `vein-server` for each repo decides what lands and what comes out again.

| GitHub | Here |
| --- | --- |
| Pull requests | Changes go straight to trunk, and Vein takes out the ones that break it |
| Reviews | Read any change: its overview, a guide by the agent that made it, the diff, and a chat with the agent. A change only waits for you if it can't be undone, if agents couldn't fix it, or if they ask you |
| The network graph | The first screen: what waits for you, and everything that started, was pushed and got to trunk, as lines that leave trunk and come back. It reads Git too, so it also has what didn't land through Vein |
| Issues | Tasks, which one agent at a time claims |
| Notifications | The inbox |

## Try it

It needs Bun 1.5 or newer, and a checkout of `doomed` next to the one of `vein`.

```sh
cd app
bun install
bun run demo
```

This prints an address and a key to sign in with. The shop in the demo is made up. The change to Vein in it is a real one: the pull request that added this app. `demo/engine.ts` stands in for `vein-server`, so the demo doesn't need Blood.

## Set it up

```sh
blood build vein_server.main -o bin/vein-server     # in the top folder
cd app
cp hub.example.json hub.json
bun run hub repo add builtbyfriends/doomed           # once for each repo
bun run hub agent add ada --signer ada.pub           # prints the key of the agent
bun run web && bun run hub
bun run hub key                                      # signs you in
```

`repo add` copies the repo, reads its scripts to find its checks, and says what it chose. Its settings are in `.vein-hub/trains/<name>.json`. The hub then runs a `vein-server` for it. For one that you run yourself, set its address as `engine` in `hub.json`.

**A server that already runs.** One `vein-server` can have many repos (`--repos-config`), which it calls `owner/name`. The hub can show those, and never changes them:

```json
{
  "sharedServer": { "url": "http://127.0.0.1:7420", "tokenEnv": "VEIN_API_TOKEN", "every": 60 },
  "repos": [{ "name": "md", "shared": "nvsd/md", "git": "/path/to/nvsd__md.git", "train": "/path/to/nvsd__md.train.json" }]
}
```

Put the token in that environment variable, not in `hub.json`. Without it, only the code shows. Every agent with a key can clone all repos here, so don't make keys if some of them shouldn't.

`../deploy/hub/install-launchd.sh` keeps all of it running on a Mac.

**GitHub.** New commits there come here within half a minute. What lands here stays here until you set `"publish": true` for the repo, because a push to trunk can deploy. Neither side is ever overwritten: if both have commits that the other lacks, the repo's page says so.

**Addresses.** The hub and its servers only listen on this computer. To reach the hub from elsewhere, put a tunnel with HTTPS in front of the hub's port, and set `url`. Never expose a `vein-server`: it doesn't check who asks.

**Signing in with Cloudflare.** With [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/) in front of the tunnel, people sign in there and don't need the key:

```json
{
  "url": "https://vein.example.com",
  "access": {
    "team": "https://example.cloudflareaccess.com",
    "audience": "<audience tag of the application for the app>",
    "toolsAudience": "<audience tag of the application for /mcp>",
    "emails": ["you@example.com"]
  }
}
```

- Make two self-hosted applications: one for the whole address, and one for `/mcp` with managed OAuth turned on. They have to be separate, because a tool's token for a shared one would also open the app, where it could answer its own questions.
- Make `/api`, `/api/*`, `/r/*` and `/as/*` public in the first one. The `vein` CLI, Git and agents that run on their own can't sign in there, and the hub still asks them for a key.
- Everyone in `emails` acts as `person`. The hub checks Cloudflare's signature on each request, and never trusts a plain header with an email address.
- Tools that connect to `/mcp` this way are together one agent, `signed-in-tools`. Revoke it on the Agents page to keep them all out.
- Build the app for that address, with `VEIN_HUB_URL=https://vein.example.com bun run web`. The desktop app can't sign in with Cloudflare.

## For agents

`GET /api` lists every operation, and `/mcp` has the same ones as MCP tools. Both take the agent's key as a bearer token.

```sh
git clone http://agent:$VEIN_KEY@127.0.0.1:4300/r/doomed.git
# commit on trunk, then:
vein land --server http://127.0.0.1:4300/as/$VEIN_KEY/r/doomed --config train.json --sign-key ~/.ssh/ada \
  --thread-id <task> --intent "What and why" --auto-check --sync
```

- `write_chapter` adds to the guide of a change, `report_finding` puts a problem on a line of it, and `note_change` answers what people write there.
- `ask_human` puts a question in the inbox, and `wait_for_answer` waits for the answer.
- A change to one of the repo's `irreversible_paths` doesn't land until the person says so. That covers exactly that edit, also after a rebase.
- An agent can't answer questions, park or drop changes, or send in central checks.

## In Cursor, VS Code, Codex and other coding tools

These tools have GitHub built in, and their GitHub buttons can't point at Vein. So Vein comes to them as an MCP server, and its tools show cards in the chat ([MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview)):

| Tool | What the person sees |
| --- | --- |
| `show_change` | How a change is doing, its checks with their logs, findings, and the code of each file |
| `show_work` | What needs them, open changes, tasks to start, and what landed |
| `ask_human`, `show_question` | A question with its options |
| `show_view` | A card that the agent puts together from text, facts, tables, bars, buttons, and any of the above |

- "Fix it", "Start" and the options of a question write to the chat, as the person. What lets a change land is only decided in Vein, because the hub can't tell a card from the agent that opened it.
- A card stays up to date while something in it can change. What it says about changes, checks, tasks and questions comes from the hub, also in a card that an agent puts together.
- Tools without cards get the same as text.

Add an agent with `bun run hub agent add <name>`, put its key in `VEIN_AUTH`, and connect to `/mcp`. Before version 3.37, Cursor doesn't read variables whose names end in `_KEY`.

```jsonc
// Cursor: ~/.cursor/mcp.json
{ "mcpServers": { "vein": { "url": "http://127.0.0.1:4300/mcp", "headers": { "Authorization": "Bearer ${env:VEIN_AUTH}" } } } }

// VS Code: .vscode/mcp.json, and turn on chat.mcp.apps.enabled for the cards
{ "servers": { "vein": { "type": "http", "url": "http://127.0.0.1:4300/mcp", "headers": { "Authorization": "Bearer ${env:VEIN_AUTH}" } } } }
```

```toml
# Codex: ~/.codex/config.toml
[features]
apps = true
enable_mcp_apps = true

[mcp_servers.vein]
url = "http://127.0.0.1:4300/mcp"
bearer_token_env_var = "VEIN_AUTH"
```

```sh
# Claude Code, which shows text in the terminal
claude mcp add --transport http vein http://127.0.0.1:4300/mcp --header "Authorization: Bearer $VEIN_AUTH"
```

Conductor takes MCP servers in its settings, and shows text as far as we know. claude.ai needs OAuth and a public address, which Cloudflare Access can add (see *Signing in with Cloudflare*).

`bun run demo` prints a key to try this with. `bun run web` builds the cards too.

## The desktop app

`VEIN_HUB_URL=https://… bun run dmg` makes a Mac app that talks to that hub.
