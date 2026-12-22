import { openPanelLink, type PanelLink } from "../bridge/channel";
import type { Command, Snapshot } from "../bridge/protocol";

export interface PanelState {
  status: "connecting" | "connected" | "unreachable" | "closed";
  snapshot: Snapshot | null;
  /** Goes up with every snapshot, so inputs know when the form has answered. */
  version: number;
}

const RETRY_MS = 1000;
const SILENT_MS = 6000;

/** The panel's end of the link. Never shows a record whose form has stopped answering. */
export class PanelClient {
  private state: PanelState = { status: "connecting", snapshot: null, version: 0 };
  private readonly listeners = new Set<() => void>();
  private readonly link: PanelLink;
  private readonly timer: ReturnType<typeof setInterval>;
  /** Time spent visible without hearing from the form. Hidden tabs are throttled, so they do not count. */
  private silentFor = 0;

  constructor(readonly session: string) {
    this.link = openPanelLink(session);
    this.link.onMessage = (message) => {
      this.silentFor = 0;
      if (message.type === "snapshot")
        this.update({ status: "connected", snapshot: message.snapshot, version: this.state.version + 1 });
      else if (message.type === "closed") this.update({ ...this.state, status: "closed", snapshot: null });
      else if (this.state.status !== "connected") this.hello();
    };
    this.timer = setInterval(() => this.tick(), RETRY_MS);
    this.hello();
  }

  getState = (): PanelState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  send = (command: Command): void => this.link.send({ type: "command", command });

  setStageOpen = (stageOpen: boolean): void => this.link.send({ type: "layout", stageOpen });

  reportWidth = (width: number): void => this.link.send({ type: "width", width });

  resize = (by: number, done: boolean): void => this.link.send({ type: "resize", by, done });

  dispose(): void {
    clearInterval(this.timer);
    this.link.close();
  }

  private hello(): void {
    this.link.send({ type: "hello" });
  }

  private tick(): void {
    if (document.visibilityState === "hidden") return;
    this.silentFor += RETRY_MS;
    if (this.state.status !== "connected") this.hello();
    if (this.silentFor >= SILENT_MS && (this.state.status === "connecting" || this.state.status === "connected"))
      this.update({ ...this.state, status: "unreachable", snapshot: null });
  }

  private update(state: PanelState): void {
    this.state = state;
    this.listeners.forEach((l) => l());
  }
}
