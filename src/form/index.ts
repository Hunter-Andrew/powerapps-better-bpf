import { allColumns, validateConfig } from "../core/config";
import type { BPFConfig } from "../core/types";
import { claimPanel, closePanel, ownsPanel, PANEL_ID } from "../sidePane";
import { NarrowPane } from "./narrow";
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

/** Local storage: whether the user last left the side bar collapsed, so it stays that way on the next record. */
const COLLAPSED_KEY = "ach_bpfpanel_collapsed";
const COLLAPSE_CHECK_MS = 500;

const isCollapsed = () => sidePanes().state === PANES_COLLAPSED;
const wasCollapsed = () => localStorage.getItem(COLLAPSED_KEY) === "1";

function rememberCollapsed(): void {
  // The state is about whichever pane is selected, which may be someone else's.
  if (sidePanes().getSelectedPane()?.paneId !== PANEL_ID || isCollapsed() === wasCollapsed()) return;
  localStorage.setItem(COLLAPSED_KEY, isCollapsed() ? "1" : "0");
}

let active: { session: FormSession; stopWatching: () => void; collapseTimer?: ReturnType<typeof setInterval> } | null = null;

function stop(): void {
  if (!active) return;
  active.stopWatching();
  clearInterval(active.collapseTimer);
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
  const isShowing = () => ownsPanel(sessionId) && !isCollapsed() && sidePanes().getSelectedPane()?.paneId === PANEL_ID;
  const narrow = new NarrowPane(sessionId, isShowing, (wide) => width.widened(wide), () => width.narrowFailed());
  const width: PanelWidth = new PanelWidth(isCollapsed, (pixels) => {
    const pane = ownsPanel(sessionId) ? sidePanes().getPane(PANEL_ID) : undefined;
    if (pane) pane.width = pixels;
  }, narrow);
  const session = new FormSession(sessionId, form, config, problems, usable ? allColumns(config) : [], loadOptions.debug === true, width);
  active = {
    session,
    stopWatching: watchForLeaving(form, () => {
      stop();
      closePanel(Xrm, sessionId);
      setTimeout(() => !active && NarrowPane.clear(), 1000);
    }),
  };

  const existing = sidePanes().getPane(PANEL_ID);
  const panel = existing ?? (await sidePanes().createPane({ paneId: PANEL_ID, title: "BPF", canClose: false, width: PanelWidth.initial() }));
  // The user may have moved on while the panel was being created: to another form with a BPF, or elsewhere.
  if (active?.session !== session) return closePanel(Xrm, sessionId);
  width.show(false);
  if (!existing && wasCollapsed()) sidePanes().state = PANES_COLLAPSED;
  active.collapseTimer = setInterval(rememberCollapsed, COLLAPSE_CHECK_MS);
  await panel.navigate(
    loadOptions.customPage
      ? // Param("recordId") is the one free value a custom page can receive that is checked to be a GUID.
        { pageType: "custom", name: loadOptions.customPage, recordId: sessionId }
      : { pageType: "webresource", webresourceName: PANEL_WEB_RESOURCE, data: sessionId },
  );
}
