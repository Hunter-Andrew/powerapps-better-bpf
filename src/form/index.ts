import { allColumns, validateConfig } from "../core/config";
import type { ProcessConfig } from "../core/types";
import { FormSession } from "./session";

declare global {
  interface Window {
    ProcessPaneConfigs?: Record<string, ProcessConfig>;
  }
}

/** Set as a parameter on the form's OnLoad handler. Both are optional. */
interface LoadOptions {
  /** Name of a custom page hosting the PCF. Without it the pane is the HTML web resource. */
  customPage?: string;
  /** Shows connection details at the bottom of the pane. */
  debug?: boolean;
}

const PANE_ID = "ach_processpane";
const PANE_WEB_RESOURCE = "ach_/processpane/pane.html";
/** Shared by all frames in this browser tab: the session that currently owns the pane. */
const OWNER_KEY = "ach_processpane_owner";
const WATCH_MS = 500;
/** Page context can lag behind a form load, so leaving must be seen several times in a row. */
const LEFT_AFTER = 3;

/* eslint-disable @typescript-eslint/no-explicit-any */
const sidePanes = () => (Xrm.App as any).sidePanes;

let active: { session: FormSession; watcher: ReturnType<typeof setInterval> } | null = null;

const bare = (id: string | null | undefined) => (id ?? "").replace(/[{}]/g, "").toLowerCase();

function stop(): void {
  if (!active) return;
  clearInterval(active.watcher);
  active.session.dispose();
  active = null;
}

function isShowing(form: Xrm.FormContext): boolean {
  const page = (Xrm.Utility.getPageContext() as any)?.input ?? {};
  return (
    page.pageType === "entityrecord" &&
    page.entityName === form.data.entity.getEntityName() &&
    bare(page.entityId) === bare(form.data.entity.getId())
  );
}

/** Closes the pane once the user has left the record, unless another form has taken it over. */
function watch(sessionId: string, form: Xrm.FormContext): ReturnType<typeof setInterval> {
  let misses = 0;
  return setInterval(() => {
    misses = isShowing(form) ? 0 : misses + 1;
    if (misses < LEFT_AFTER) return;
    stop();
    if (sessionStorage.getItem(OWNER_KEY) === sessionId) sidePanes().getPane(PANE_ID)?.close();
  }, WATCH_MS);
}

/** Form OnLoad handler. Tick "Pass execution context as first parameter". */
export async function onLoad(context: Xrm.Events.EventContext, loadOptions: LoadOptions = {}): Promise<void> {
  stop();
  const form = context.getFormContext();
  const entity = form.data.entity.getEntityName();
  const config = window.ProcessPaneConfigs?.[entity] ?? null;
  const problems = config ? validateConfig(config) : [`No process is configured for "${entity}". Add its config library to this form.`];
  if (config && config.primaryEntityLogicalName !== entity)
    problems.push(`The config registered for "${entity}" is for "${config.primaryEntityLogicalName}".`);

  const sessionId = crypto.randomUUID();
  sessionStorage.setItem(OWNER_KEY, sessionId);
  const usable = config && problems.length === 0;
  active = {
    session: new FormSession(sessionId, form, config, problems, usable ? allColumns(config) : [], loadOptions.debug === true),
    watcher: watch(sessionId, form),
  };

  const existing = sidePanes().getPane(PANE_ID);
  const pane = existing ?? (await sidePanes().createPane({ paneId: PANE_ID, title: "Process", canClose: false, width: 360 }));
  // The user may have moved on while the pane was being created.
  if (sessionStorage.getItem(OWNER_KEY) !== sessionId) return;
  await pane.navigate(
    loadOptions.customPage
      ? // Param("recordId") is the one free value a custom page can receive that is checked to be a GUID.
        { pageType: "custom", name: loadOptions.customPage, recordId: sessionId }
      : { pageType: "webresource", webresourceName: PANE_WEB_RESOURCE, data: sessionId },
  );
}
