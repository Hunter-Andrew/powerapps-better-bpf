import * as React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { PaneClient } from "./client";

const session = new URLSearchParams(location.search).get("data");
const root = createRoot(document.getElementById("root") as HTMLElement);
root.render(session ? <App client={new PaneClient(session)} host="web resource" /> : <p>Open this pane from a form.</p>);
