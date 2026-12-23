// Builds the form script and the config check page into build/.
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

const page = await build({ ...common, entryPoints: ["src/check/page.ts"], write: false });
const html = await readFile(join(root, "src/check/page.html"), "utf8");
await writeFile(join(root, "build/check.html"), html.replace("/*SCRIPT*/", () => page.outputFiles[0].text.replace(/<\/script/gi, "<\\/script")));
