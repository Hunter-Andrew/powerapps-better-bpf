import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import { App } from "../src/pane/App";
import { PaneClient } from "../src/pane/client";
import { IInputs, IOutputs } from "./generated/ManifestTypes";

/** Hosts the pane inside a custom page. All behaviour lives in src/pane. */
export class ProcessPane implements ComponentFramework.StandardControl<IInputs, IOutputs> {
  private container!: HTMLDivElement;
  private root!: Root;
  private client: PaneClient | null = null;

  public init(context: ComponentFramework.Context<IInputs>, _changed: () => void, _state: ComponentFramework.Dictionary, container: HTMLDivElement): void {
    this.container = container;
    context.mode.trackContainerResize(true);
    this.root = createRoot(container);
    this.updateView(context);
  }

  public updateView(context: ComponentFramework.Context<IInputs>): void {
    const height = context.mode.allocatedHeight;
    this.container.style.height = height > 0 ? `${height}px` : "100%";

    const session = context.parameters.sessionId.raw?.trim() ?? "";
    if (session !== (this.client?.session ?? "")) {
      this.client?.dispose();
      this.client = session ? new PaneClient(session) : null;
    }
    this.root.render(
      this.client
        ? React.createElement(App, { key: session, client: this.client, host: "PCF" })
        : React.createElement("p", null, "Waiting for a session ID."),
    );
  }

  public getOutputs(): IOutputs {
    return {};
  }

  public destroy(): void {
    this.root.unmount();
    this.client?.dispose();
  }
}
