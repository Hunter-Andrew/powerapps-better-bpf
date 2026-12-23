import type { BPFConfig } from "./types";

/** The script web resource for a valid config. */
export function configScript(config: BPFConfig, source: string): string {
  const { $schema: _, ...rest } = config as BPFConfig & { $schema?: string };
  return `// Generated from ${source.replace(/[\r\n]/g, " ")}. Do not edit.
window.BetterBPFConfigs = window.BetterBPFConfigs || {};
window.BetterBPFConfigs[${JSON.stringify(rest.primaryEntityLogicalName)}] = ${JSON.stringify(rest, null, 2)};
`;
}
