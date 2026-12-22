import * as React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { PanelClient } from "./client";

const session = new URLSearchParams(location.search).get("data");
const root = createRoot(document.getElementById("root") as HTMLElement);
root.render(session ? <App client={new PanelClient(session)} host="web resource" /> : <p>Open this panel from a form.</p>);
