import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import { bareId, findSession, openForms, type Place } from "../src/bridge/registry";
import { App } from "../src/panel/App";
import { PanelClient } from "../src/panel/client";
import { IInputs, IOutputs } from "./generated/ManifestTypes";

const LOOK_MS = 300;
/** Longer than a form script normally takes to start. */
const PATIENCE_MS = 8000;

/** Puts the panel on a form. All behaviour lives in src/panel. */
export class BPFPanel implements ComponentFramework.StandardControl<IInputs, IOutputs> {
  private context!: ComponentFramework.Context<IInputs>;
  private root!: Root;
  private client: PanelClient | null = null;
  private place: Place = {};
  private timer: ReturnType<typeof setInterval> | undefined;
  private lookingSince = Date.now();
  private drawn = "";

  public init(context: ComponentFramework.Context<IInputs>, _changed: () => void, _state: ComponentFramework.Dictionary, container: HTMLDivElement): void {
    this.context = context;
    container.style.width = "100%";
    this.root = createRoot(container);
    this.timer = setInterval(() => this.look(), LOOK_MS);
    this.look();
  }

  public updateView(context: ComponentFramework.Context<IInputs>): void {
    this.context = context;
    this.look();
  }

  /** The panel never changes the column it is placed on. */
  public getOutputs(): IOutputs {
    return {};
  }

  public destroy(): void {
    clearInterval(this.timer);
    this.root.unmount();
    this.client?.dispose();
  }

  /** Which record this is on. Microsoft does not document contextInfo, so it may be missing. */
  private where(): Place {
    const info = (this.context.mode as { contextInfo?: { entityTypeName?: string; entityId?: string } }).contextInfo;
    return info?.entityTypeName ? { entity: info.entityTypeName, recordId: bareId(info.entityId) } : {};
  }

  /** Connects to the form this is on. The form's script may start later, and the form may move to another record. */
  private look(): void {
    const before = this.place;
    this.place = this.where();
    const found = findSession(this.place);
    // A new record's ID may be known here before or after the script has it, which is not a different record.
    const movedOn = this.place.entity !== before.entity || (Boolean(before.recordId) && this.place.recordId !== before.recordId);
    if ((found && found !== this.client?.session) || (movedOn && !found)) {
      this.client?.dispose();
      this.client = found ? new PanelClient(found) : null;
      this.lookingSince = Date.now();
    }
    this.draw();
  }

  private draw(): void {
    const late = !this.client && Date.now() - this.lookingSince > PATIENCE_MS;
    const details = late ? `on: ${JSON.stringify(this.place)}\nforms: ${JSON.stringify(openForms())}` : "";
    const drawn = `${this.client?.session}|${details}`;
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    this.root.render(React.createElement(App, { key: this.client?.session ?? "none", client: this.client, details }));
  }
}
