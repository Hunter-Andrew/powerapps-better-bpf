// Removes the last panel build. pcf-scripts reports success even when compiling fails, and an old
// panel left behind would then be packed. Without it, build-solutions.mjs stops instead.
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { root } from "./load-core.mjs";

await rm(join(root, "out/controls"), { recursive: true, force: true });
