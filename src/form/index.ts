import { allColumns, validateConfig } from "../core/config";
import type { BPFConfig } from "../core/types";
import { claimPanel, closePanel, ownsPanel, PANEL_ID } from "../sidePane";
import { watchForLeaving } from "./page";
import { FormSession } from "./session";
import { PanelWidth } from "./width";

declare global {
  interface Window {
    BetterBPFConfigs?: Record<string, BPFConfig>;
  }
}

/** Set as a parameter on the form's OnLoad handler. Both are optional. */
interface LoadOptions {
  /** Name of a custom page hosting the PCF. Without it the panel is the HTML web resource. */
  customPage?: string;
  /** Shows connection details at the bottom of the panel. */
  debug?: boolean;
}

/** Documented value of sidePanes.state when the user has collapsed the side bar. */
const PANES_COLLAPSED = 0;
const PANEL_WEB_RESOURCE = "ach_/betterbpf/panel.html";

/* eslint-disable @typescript-eslint/no-explicit-any */
const sidePanes = () => (Xrm.App as any).sidePanes;

let active: { session: FormSession; stopWatching: () => void } | null = null;

function stop(): void {
  if (!active) return;
  active.stopWatching();
  active.session.dispose();
  active = null;
}

/** Form OnLoad handler. Tick "Pass execution context as first parameter". */
export async function onLoad(context: Xrm.Events.EventContext, loadOptions: LoadOptions = {}): Promise<void> {
  stop();
  const form = context.getFormContext();
  const entity = form.data.entity.getEntityName();
  const config = window.BetterBPFConfigs?.[entity] ?? null;
  const problems = config ? validateConfig(config) : [`No BPF is configured for "${entity}". Add its config library to this form.`];
  if (config && config.primaryEntityLogicalName !== entity)
    problems.push(`The config registered for "${entity}" is for "${config.primaryEntityLogicalName}".`);

  const sessionId = crypto.randomUUID();
  claimPanel(sessionId);
  const usable = config && problems.length === 0;
  const width = new PanelWidth(() => sidePanes().state === PANES_COLLAPSED, (pixels) => {
    const pane = ownsPanel(sessionId) ? sidePanes().getPane(PANEL_ID) : undefined;
    if (pane) pane.width = pixels;
  });
  const session = new FormSession(sessionId, form, config, problems, usable ? allColumns(config) : [], loadOptions.debug === true, width);
  active = {
    session,
    stopWatching: watchForLeaving(form, () => {
      stop();
      closePanel(Xrm, sessionId);
    }),
  };

  const existing = sidePanes().getPane(PANEL_ID);
  const panel = existing ?? (await sidePanes().createPane({ paneId: PANEL_ID, title: "BPF", canClose: false, width: PanelWidth.initial() }));
  // The user may have moved on while the panel was being created: to another form with a BPF, or elsewhere.
  if (active?.session !== session) return closePanel(Xrm, sessionId);
  width.show(false);
  await panel.navigate(
    loadOptions.customPage
      ? // Param("recordId") is the one free value a custom page can receive that is checked to be a GUID.
        { pageType: "custom", name: loadOptions.customPage, recordId: sessionId }
      : { pageType: "webresource", webresourceName: PANEL_WEB_RESOURCE, data: sessionId },
  );
}
