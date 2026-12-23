import type { BPFConfig } from "./types";

/** The script web resource for a valid config. Comments are left out: they are only for readers of the JSON. */
export function configScript(config: BPFConfig, source: string): string {
  const { $schema: _, ...rest } = config as BPFConfig & { $schema?: string };
  return `// Generated from ${source.replace(/[\r\n]/g, " ")}. Do not edit.
window.BetterBPFConfigs = window.BetterBPFConfigs || {};
window.BetterBPFConfigs[${JSON.stringify(rest.primaryEntityLogicalName)}] = ${JSON.stringify(rest, (key, value) => (key === "comment" ? undefined : value), 2)};
`;
}
