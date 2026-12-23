import { registerForm } from "../bridge/registry";
import { allColumns, validateConfig } from "../core/config";
import type { BPFConfig } from "../core/types";
import { FormSession } from "./session";

declare global {
  interface Window {
    BetterBPFConfigs?: Record<string, BPFConfig>;
  }
}

/** Set as a parameter on the form's OnLoad handler. Optional. */
interface LoadOptions {
  /** Shows connection details at the bottom of the panel. */
  debug?: boolean;
}

interface OpenForm {
  form: Xrm.FormContext;
  stop(): void;
}

/** Forms stay here after the user leaves them, because the platform does not say when that happens. */
const MAX_FORMS = 10;
let open: OpenForm[] = [];

function isGone(form: Xrm.FormContext): boolean {
  try {
    form.data.entity.getId();
    return false;
  } catch {
    return true;
  }
}

/** Form OnLoad handler. Tick "Pass execution context as first parameter". */
export function onLoad(context: Xrm.Events.EventContext, loadOptions: LoadOptions = {}): void {
  const form = context.getFormContext();
  const keep = open.filter((o) => o.form !== form && !isGone(o.form)).slice(0, MAX_FORMS - 1);
  open.filter((o) => !keep.includes(o)).forEach((o) => o.stop());

  const entity = form.data.entity.getEntityName();
  const config = window.BetterBPFConfigs?.[entity] ?? null;
  const problems = config ? validateConfig(config) : [`No BPF is configured for "${entity}". Add its config library to this form.`];
  if (config && config.primaryEntityLogicalName !== entity)
    problems.push(`The config registered for "${entity}" is for "${config.primaryEntityLogicalName}".`);

  const id = crypto.randomUUID();
  const columns = config && problems.length === 0 ? allColumns(config) : [];
  const session = new FormSession(id, form, config, problems, columns, loadOptions.debug === true);
  const unregister = registerForm({ session: id, entity, recordId: () => form.data.entity.getId() });
  const stop = () => {
    unregister();
    session.dispose();
  };
  open = [{ form, stop }, ...keep];
}
