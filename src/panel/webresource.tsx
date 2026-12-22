import * as React from "react";
import { createRoot } from "react-dom/client";
import { closePanel } from "../sidePane";
import { App } from "./App";
import { PanelClient } from "./client";

/** A backstop for when the form is gone before its script could remove the panel. */
function closeWithForm(client: PanelClient): void {
  let connected = false;
  client.subscribe(() => {
    const { status } = client.getState();
    connected ||= status === "connected";
    if (connected && (status === "closed" || status === "unreachable")) closePanel((window.parent as { Xrm?: unknown }).Xrm, client.session);
  });
}

const session = new URLSearchParams(location.search).get("data");
const root = createRoot(document.getElementById("root") as HTMLElement);
if (session) {
  const client = new PanelClient(session);
  closeWithForm(client);
  root.render(<App client={client} host="web resource" />);
} else root.render(<p>Open this panel from a form.</p>);
