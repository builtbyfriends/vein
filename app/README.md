# Vein app

A place for repositories where agents do the work, and a person only comes in when a decision is theirs. It is a [Doomed](https://github.com/builtbyfriends/doomed) app for people, and a hub that agents talk to. Behind them, one `vein-server` for each repo decides what lands and what comes out again.

| GitHub | Here |
| --- | --- |
| Pull requests | Changes go straight to trunk, and Vein takes out the ones that break it |
| Reviews | Read any change: its overview, a guide by the agent that made it, the diff, and a chat with the agent. A change only waits for you if it can't be undone, if agents couldn't fix it, or if they ask you |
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

**A server that already runs.** With the changes in [pull request 4](https://github.com/builtbyfriends/vein/pull/4), which aren't on `main` yet, one `vein-server` can have many repos, which it calls `owner/name`. The hub can show those, and never changes them:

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

## The desktop app

`VEIN_HUB_URL=https://… bun run dmg` makes a Mac app that talks to that hub.
