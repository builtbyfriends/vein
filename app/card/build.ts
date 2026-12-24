// Puts the card, its styles and the bridge into one page, because a coding tool only takes one. The hub sends dist/card.html.
import { join } from "../hub/files";

const here = import.meta.dir;
const build = Bun.spawn(["bunx", "--bun", "doomed", "web"], { cwd: here, stdout: "inherit", stderr: "inherit" });
if ((await build.exited) !== 0) throw new Error("The card didn't build");

const bridge = await Bun.build({ entrypoints: [join(here, "bridge.ts")], target: "browser", format: "iife", minify: true });
const read = (name: string) => Bun.file(join(here, "dist/web", name)).text();
/** Nothing in a script can end its tag. The other way to write "<" is the same in text and in patterns. */
const inside = (script: string) => script.replace(/<(?=\/script|!--)/gi, "\\x3c");

// The page is as high as the card, and not as high as the window.
const FIT = "html,body{background:var(--surface-low);overflow:auto;height:auto}#app{min-height:0!important;height:auto!important;overflow:visible!important}";
const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Vein</title>
<style>${await read("styles.css")}${FIT}</style>
<script>${inside(await bridge.outputs[0]!.text())}</script>
</head>
<body>
<div id="app"></div>
<script type="module">${inside(await read("app.js"))}</script>
</body>
</html>
`;
const file = join(here, "../dist/card.html");
await Bun.write(file, page);
console.log(`Built the card, ${Math.round(page.length / 1024)} KB`);
