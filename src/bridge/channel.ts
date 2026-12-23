import type { FormMessage, PanelMessage } from "./protocol";

/** One end of the link between a form and its panels. */
export interface Link<Out, In> {
  send(message: Out): void;
  close(): void;
  /** Set once, before the first message is expected. */
  onMessage: (message: In) => void;
}

export type FormLink = Link<FormMessage, PanelMessage>;
export type PanelLink = Link<PanelMessage, FormMessage>;

interface Envelope {
  from: "form" | "panel";
  body: unknown;
}

/**
 * Links a form and its panels over a BroadcastChannel named after the session, a new random
 * GUID for every form load. Two browser tabs never share one, so nothing crosses over.
 * Both ends must be on the same web origin.
 */
function open<Out, In>(session: string, self: "form" | "panel"): Link<Out, In> {
  const channel = new BroadcastChannel(`ach-bpf-panel:${session.replace(/[{}]/g, "").toLowerCase()}`);
  const link: Link<Out, In> = {
    onMessage: () => undefined,
    send: (body) => channel.postMessage({ from: self, body } satisfies Envelope),
    close: () => channel.close(),
  };
  channel.onmessage = (event: MessageEvent<Envelope>) => {
    if (event.data?.from && event.data.from !== self) link.onMessage(event.data.body as In);
  };
  return link;
}

export const openFormLink = (session: string): FormLink => open(session, "form");
export const openPanelLink = (session: string): PanelLink => open(session, "panel");
