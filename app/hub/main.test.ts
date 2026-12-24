import { afterAll, beforeAll, expect, test } from "bun:test";
import { join, makeFolder, remove, tempFolder } from "./files";

let dir: string;
beforeAll(async () => {
  dir = await tempFolder("vein-main-");
  await Bun.write(join(dir, "ada.pub"), "ssh-ed25519 AAAAC3Nza ada@laptop\n");
  await Bun.write(join(dir, "hub.json"), JSON.stringify({ data: "data", veinServer: { command: "vein-server", allowedSigners: "signers" } }));
});
afterAll(() => remove(dir));

const hub = async (...args: string[]) => {
  const run = Bun.spawn([process.execPath, join(import.meta.dir, "main.ts"), ...args, "--config", join(dir, "hub.json")], { stdout: "pipe", stderr: "pipe" });
  const [out, problem, code] = await Promise.all([run.stdout.text(), run.stderr.text(), run.exited]);
  return { out: out.trim(), problem: problem.trim(), code };
};

test("an agent gets no key when its signing key can't be added", async () => {
  await makeFolder(join(dir, "signers"));
  const failed = await hub("agent", "add", "ada", "--signer", join(dir, "ada.pub"));
  expect(failed.code).toBe(1);
  expect(failed.out).toBe("");
  expect(failed.problem).toContain("signers");
  expect((await hub("agent", "list")).out).toBe("");

  await remove(join(dir, "signers"));
  const added = await hub("agent", "add", "ada", "--signer", join(dir, "ada.pub"));
  expect(added.out).toStartWith("vein_agent_");
  expect((await hub("agent", "list")).out).toBe("ada");
  expect(await Bun.file(join(dir, "signers")).text()).toBe("ada@vein ssh-ed25519 AAAAC3Nza\n");
});

test("a name that an agent can't have adds no signing key", async () => {
  const { code } = await hub("agent", "add", "Not a name", "--signer", join(dir, "ada.pub"));
  expect(code).toBe(1);
  expect(await Bun.file(join(dir, "signers")).text()).not.toContain("Not a name");
});

test("a new signing key takes the place of the agent's old one, and only that", async () => {
  const signers = join(dir, "signers");
  await Bun.write(signers, "# Doomed\ndoomed ssh-ed25519 AAAADoomed\nada@vein ssh-ed25519 AAAAOld\nadam@vein ssh-ed25519 AAAAAdam");
  expect((await hub("agent", "add", "ada", "--signer", join(dir, "ada.pub"))).code).toBe(0);
  expect(await Bun.file(signers).text()).toBe("# Doomed\ndoomed ssh-ed25519 AAAADoomed\nadam@vein ssh-ed25519 AAAAAdam\nada@vein ssh-ed25519 AAAAC3Nza\n");
});
