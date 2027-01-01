import { allColumns } from "./config";
import type { BPFConfig } from "./types";

/** What matters to the BPF about one of a table's forms. */
export interface BPFForm {
  name: string;
  columns: string[];
  /** The On Load handler. Null on a form that does not run the BPF. */
  handler: { enabled: boolean; passesContext: boolean } | null;
  hasPanel: boolean;
}

/** Checks that a form which runs the BPF has all it needs. Returns every problem found. */
export function checkForm(config: BPFConfig, form: BPFForm): string[] {
  const errors = allColumns(config)
    .filter((c) => !form.columns.includes(c))
    .map((c) => `Column "${c}" is not on the form. Add it; it can be hidden.`);
  if (form.handler && !form.handler.enabled) errors.push("The On Load handler is turned off.");
  if (form.handler && !form.handler.passesContext) errors.push(`The On Load handler does not have "Pass execution context as first parameter" ticked.`);
  if (!form.hasPanel) errors.push("The BPF Panel is not on the form.");
  return errors;
}
