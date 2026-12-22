// Builds the form script and the HTML web resource version of the pane into build/.
import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { root } from "./load-core.mjs";

const common = {
  bundle: true,
  minify: true,
  target: "es2020",
  legalComments: "none",
  define: { "process.env.NODE_ENV": '"production"' },
  absWorkingDir: root,
};

export async function buildScripts() {
  const out = resolve(root, "build");
  await mkdir(out, { recursive: true });
  const [, pane] = await Promise.all([
    build({ ...common, entryPoints: ["src/form/index.ts"], format: "iife", globalName: "ach.ProcessPane", outfile: "build/form.js" }),
    build({ ...common, entryPoints: ["src/pane/webresource.tsx"], format: "iife", write: false }),
  ]);
  const script = pane.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
  await writeFile(
    resolve(out, "pane.html"),
    `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Process</title>
<style>html,body,#root{height:100%;margin:0}</style>
</head>
<body>
<div id="root"></div>
<script>${script}</script>
</body>
</html>
`,
  );
}

await buildScripts();
