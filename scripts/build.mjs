// Builds the form script and the check and diagram pages into build/.
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { root } from "./load-core.mjs";

const common = {
  format: "iife",
  bundle: true,
  minify: true,
  target: "es2020",
  legalComments: "eof",
  absWorkingDir: root,
};
await build({ ...common, entryPoints: ["src/form/index.ts"], globalName: "ach.BetterBPF", outfile: "build/form.js" });

/** Puts a page's script inside its HTML, so that the page is a single file. */
async function buildPage(name, folder, script) {
  const page = await build({ ...common, entryPoints: [join("src", folder, script)], write: false });
  const html = await readFile(join(root, "src", folder, "page.html"), "utf8");
  await writeFile(join(root, "build", `${name}.html`), html.replace("/*SCRIPT*/", () => page.outputFiles[0].text.replace(/<\/script/gi, "<\\/script")));
}
await buildPage("check", "check", "page.ts");
await buildPage("diagram", "diagram", "page.tsx");
