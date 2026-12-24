// bun run hub [serve] | key | agent add NAME [--signer KEY.pub] | agent revoke NAME | agent list
//           | repo add OWNER/NAME [--name NAME] [--description TEXT] [--publish]                      [--config hub.json]
import { appendFileSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadConfig } from "./config";
import { Keys } from "./keys";
import { startHub } from "./server";
import { addRepo } from "./setup";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    config: { type: "string", default: "hub.json" },
    signer: { type: "string" },
    name: { type: "string" },
    description: { type: "string" },
    publish: { type: "boolean" },
  },
});
const [command = "serve", verb, name] = positionals;

try {
  const config = loadConfig(values.config);
  if (command === "serve") {
    const { url, hub, stop } = await startHub(config);
    console.log(`Vein is at ${url}`);
    console.log(`Agents start at ${config.url}/api or ${config.url}/mcp`);
    const token = config.sharedServer?.tokenEnv;
    if (token && !process.env[token]) console.log(`Set ${token} to see how the changes in the shared repos are doing. Their code shows without it`);
    for (const { id, problem, engineOnline, readOnly } of hub.rows("repos")) {
      if (problem) console.log(`${id}: ${problem}`);
      else if (!engineOnline && !readOnly) console.log(`${id}: its vein-server doesn't answer, so nothing can land there`);
    }
    console.log("Run `bun run hub key` to see the key that signs you in");
    for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void stop().then(() => process.exit(0)));
  } else if (command === "repo" && verb === "add" && name) {
    for (const line of await addRepo(values.config, config, { from: name, name: values.name, description: values.description, publish: values.publish })) console.log(line);
    console.log("Start the hub again to serve it.");
  } else {
    const keys = new Keys(config.data, config.person);
    if (command === "key") console.log(keys.personKey);
    else if (command === "agent" && verb === "list") for (const agent of keys.agents()) console.log(agent.revoked ? `${agent.name} (revoked)` : agent.name);
    else if (command === "agent" && verb === "add" && name) {
      const signer = values.signer && readFileSync(values.signer, "utf8").trim();
      if (signer && !/^(ssh|ecdsa|sk)-\S+ \S+/.test(signer)) throw new Error(`${values.signer} isn't an SSH public key`);
      if (signer && !config.veinServer) throw new Error('Set "veinServer" in hub.json first. A vein-server that you run yourself has its own list of keys');
      console.log(keys.addAgent(name));
      if (signer) appendFileSync(config.veinServer!.allowedSigners, `${name}@vein ${signer.split(/\s+/).slice(0, 2).join(" ")}\n`);
      console.error(`This is ${name}'s key. It won't show again. An older key for ${name} no longer works.`);
    } else if (command === "agent" && verb === "revoke" && name) {
      if (!keys.revokeAgent(name)) throw new Error(`There is no agent ${name}`);
    } else throw new Error("Use: serve | key | agent add NAME | agent revoke NAME | agent list | repo add OWNER/NAME");
    keys.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
