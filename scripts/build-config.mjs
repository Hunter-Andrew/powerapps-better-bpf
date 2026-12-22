// Turns <name>.process.json into the script web resource that is added to a form.
// Usage: node scripts/build-config.mjs <name>.process.json [output.js]
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { loadCore } from "./load-core.mjs";

export async function buildConfig(input) {
  let config;
  try {
    config = JSON.parse(await readFile(input, "utf8"));
  } catch (e) {
    throw new Error(`${input}: ${e.message}`);
  }
  const errors = (await loadCore()).validateConfig(config);
  if (errors.length) throw new Error(`${input} is not valid:\n${errors.map((e) => `  - ${e}`).join("\n")}`);
  delete config.$schema;
  return `// Generated from ${basename(input)}. Do not edit.
window.ProcessPaneConfigs = window.ProcessPaneConfigs || {};
window.ProcessPaneConfigs[${JSON.stringify(config.primaryEntityLogicalName)}] = ${JSON.stringify(config, null, 2)};
`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output = input?.replace(/\.json$/, ".config.js")] = process.argv.slice(2);
  if (!input || output === input) {
    console.error("Usage: node scripts/build-config.mjs <name>.process.json [output.js]");
    process.exit(2);
  }
  try {
    await writeFile(output, await buildConfig(input));
    console.log(`Wrote ${output}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
