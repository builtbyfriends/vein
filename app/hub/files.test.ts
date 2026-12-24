import { expect, test } from "bun:test";
import { argsOf, beside, isFolder, join, makeFolder, remove, tempFolder } from "./files";

test("nothing here uses Node's modules", async () => {
  const app = join(import.meta.dir, "..");
  const from = /from "(node:|fs|path|os|crypto|util|child_process)[^"]*"/;
  for (const folder of ["hub", "demo", "src", "test"]) {
    for await (const path of new Bun.Glob(`${folder}/**/*.{ts,tsx}`).scan(app)) {
      if (!path.endsWith("files.test.ts")) expect({ path, found: from.test(await Bun.file(join(app, path)).text()) }).toEqual({ path, found: false });
    }
  }
});

test("paths are seen from the file that names them, also with odd characters", () => {
  expect(beside("/srv/vein/hub.json", "repos/a b%20#1.git")).toBe("/srv/vein/repos/a b%20#1.git");
  expect(beside("/srv/vein/hub.json", "../shop.git")).toBe("/srv/shop.git");
  expect(beside("/srv/vein/hub.json", "/data/shop.git")).toBe("/data/shop.git");
  expect(join("", "data")).toBe("data");
});

test("folders with odd names can be made and removed", async () => {
  const dir = await tempFolder("vein-files-");
  const odd = join(dir, "a b; $(c)");
  await makeFolder(odd);
  expect(await isFolder(odd)).toBe(true);
  await remove(dir);
  expect(await isFolder(dir)).toBe(false);
});

test("a command line has values, flags, and the rest", () => {
  const { values, on, rest } = argsOf(["repo", "add", "me/shop", "--name", "store", "--description=Sells = things", "--publish"], ["name", "description"], ["publish"]);
  expect(rest).toEqual(["repo", "add", "me/shop"]);
  expect(values).toEqual({ name: "store", description: "Sells = things" });
  expect(on.has("publish")).toBe(true);
  expect(() => argsOf(["--nmae", "x"], ["name"])).toThrow("There is no --nmae");
  expect(() => argsOf(["--name"], ["name"])).toThrow("--name needs a value");
});
