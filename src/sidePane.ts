export const PANEL_ID = "ach_bpfpanel";
/** In session storage, which all frames in a browser tab share: the session that currently owns the panel. */
const OWNER_KEY = "ach_bpfpanel_owner";

export const claimPanel = (session: string): void => sessionStorage.setItem(OWNER_KEY, session);
export const ownsPanel = (session: string): boolean => sessionStorage.getItem(OWNER_KEY) === session;

/** Removes the panel and its button from the app, unless another form has taken it over. */
export function closePanel(xrm: unknown, session: string): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (ownsPanel(session)) (xrm as any)?.App?.sidePanes?.getPane(PANEL_ID)?.close();
}
