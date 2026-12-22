// Builds everything and serves the fake form. Add ?host=pcf to the address to use the PCF build.
import { execSync } from "node:child_process";
import { root } from "./load-core.mjs";
import { serve } from "./serve.mjs";

for (const step of ["build:scripts", "build:config -- config/test.process.json build/test.config.js", "build:pcf"])
  execSync(`npm run -s ${step}`, { cwd: root, stdio: "inherit" });
console.log(`Open ${(await serve(8123)).url}/dev/index.html (Ctrl+C to stop)`);
