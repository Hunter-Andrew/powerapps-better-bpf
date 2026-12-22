// Builds the form script into build/.
import { build } from "esbuild";
import { root } from "./load-core.mjs";

await build({
  entryPoints: ["src/form/index.ts"],
  format: "iife",
  globalName: "ach.BetterBPF",
  outfile: "build/form.js",
  bundle: true,
  minify: true,
  target: "es2020",
  legalComments: "eof",
  absWorkingDir: root,
});
