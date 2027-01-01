import * as React from "react";
import type { Command, Snapshot, StageView } from "../bridge/protocol";
import type { PanelClient, PanelState } from "./client";
import { Field } from "./Field";
import { pin } from "./pin";
import { styles } from "./styles";

const TITLE = "Business process flow";

const nothing: PanelState = { status: "connecting", snapshot: null, version: 0 };
const never = () => () => undefined;

interface AppProps {
  /** Null until the form's script is found. */
  client: PanelClient | null;
  /** Set when looking for the script has taken too long: what the panel knows, for whoever has to fix it. */
  details: string;
}

export function App({ client, details }: AppProps): React.ReactElement {
  const state = React.useSyncExternalStore(client?.subscribe ?? never, client?.getState ?? (() => nothing));
  const { snapshot, status } = state;
  const slot = React.useRef<HTMLDivElement>(null);
  const root = React.useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = React.useState("");
  React.useLayoutEffect(() => pin(slot.current as HTMLElement, root.current as HTMLElement, setPinned), []);

  const problem = details
    ? "The BPF has not started on this form. Its On Load handler may be missing or have failed. Send the details below to your administrator."
    : status === "unreachable" && "The panel cannot reach the form. Refresh the page. If this keeps happening, send the details below to your administrator.";
  return (
    <div ref={slot}>
      <div className="ach-bpf" ref={root} role="region" aria-label={TITLE}>
        <style>{styles}</style>
        {snapshot && client ? (
          <Stages snapshot={snapshot} version={state.version} send={client.send} />
        ) : (
          <Header>{problem || (status === "closed" ? "This record is no longer open." : "Loading…")}</Header>
        )}
        {(problem || snapshot?.debug) && (
          <div className="ach-bpf-debug">
            {`session: ${client?.session ?? "none"}\nstatus: ${status}\nstays in view: ${pinned}\n`}
            {details}
          </div>
        )}
      </div>
    </div>
  );
}

/** The panel's title, with where the record is, or why nothing shows, under it. */
function Header({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <div className="ach-bpf-header">
      <span className="ach-bpf-icon">
        <svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="1.5" y="7" width="6" height="6" rx="1" />
          <rect x="13" y="1.5" width="5.5" height="5.5" rx="1" />
          <rect x="13" y="13" width="5.5" height="5.5" rx="1" />
          <path d="M7.5 10h2.75M13 4.25h-1.5q-1.25 0-1.25 1.25v9q0 1.25 1.25 1.25H13" />
        </svg>
      </span>
      <div>
        <h2>{TITLE}</h2>
        {children && (
          <div className="ach-bpf-summary" role="status">
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

interface StagesProps {
  snapshot: Snapshot;
  version: number;
  send(command: Command): void;
}

function Stages({ snapshot, version, send }: StagesProps): React.ReactElement {
  const { stages, position, total, completed } = snapshot;
  const [open, setOpen] = React.useState<{ index: number; key: string } | null>(null);

  // After a stage move every stage starts collapsed again.
  const place = `${position}/${stages[position - 1]?.key}/${completed}`;
  const [shownPlace, setShownPlace] = React.useState(place);
  if (place !== shownPlace) {
    setShownPlace(place);
    setOpen(null);
  }

  return (
    <>
      <Header>{total > 0 && `${completed ? "Complete" : `Stage ${position} of ${total}`}${snapshot.readOnly ? " (read-only)" : ""}`}</Header>
      {snapshot.problems.length > 0 && (
        <div className="ach-bpf-problems" role="alert">
          {snapshot.problems.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      )}
      {snapshot.message && open?.index !== position - 1 && (
        <div className="ach-bpf-problems" role="alert">
          <p>{snapshot.message}</p>
        </div>
      )}
      <ol>
        {stages.map((stage) => {
          const isOpen = open?.index === stage.index && open.key === stage.key;
          return (
            <Stage
              key={`${stage.index}:${stage.key}`}
              stage={stage}
              snapshot={snapshot}
              version={version}
              open={isOpen}
              toggle={() => setOpen(isOpen ? null : { index: stage.index, key: stage.key })}
              send={send}
            />
          );
        })}
      </ol>
    </>
  );
}

interface ReactivateProps {
  reasons: Snapshot["activeStatusReasons"];
  initial: number | null;
  busy: boolean;
  send(command: Command): void;
}

/** Asks for a status reason first, when there is more than one to choose from. */
function Reactivate({ reasons, initial, busy, send }: ReactivateProps): React.ReactElement {
  const id = React.useId();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [value, setValue] = React.useState<number | null>(null);
  const start = () => {
    if (reasons.length === 0) return send({ kind: "reactivate", statusReason: null });
    setValue(initial ?? reasons[0].value);
    dialog.current?.showModal();
  };
  return (
    <>
      <button type="button" className="ach-bpf-button" disabled={busy} onClick={start}>
        Reactivate
      </button>
      <dialog ref={dialog} className="ach-bpf-dialog" aria-labelledby={`${id}t`}>
        <h3 id={`${id}t`}>Reactivate this record?</h3>
        <label htmlFor={id}>Status reason after reactivating</label>
        <select id={id} className="ach-bpf-input" value={value ?? ""} onChange={(e) => setValue(Number(e.target.value))}>
          {reasons.map((r) => (
            <option key={r.value} value={r.value}>
              {r.text}
            </option>
          ))}
        </select>
        <div className="ach-bpf-actions">
          <button type="button" className="ach-bpf-button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button
            type="button"
            className="ach-bpf-button primary"
            onClick={() => {
              dialog.current?.close();
              send({ kind: "reactivate", statusReason: value });
            }}
          >
            Reactivate
          </button>
        </div>
      </dialog>
    </>
  );
}

interface StageProps {
  stage: StageView;
  snapshot: Snapshot;
  version: number;
  open: boolean;
  toggle(): void;
  send(command: Command): void;
}

function Stage({ stage, snapshot, version, open, toggle, send }: StageProps): React.ReactElement {
  const bodyId = React.useId();
  const { actions, busy } = snapshot;
  const current = stage.state === "current";
  const note = !stage.known ? "Unknown stage" : current ? (snapshot.completed ? "Completed" : "Current") : "";
  const state = stage.complete ? "Completed" : stage.state === "past" ? "Incomplete" : "";
  return (
    <li className={`ach-bpf-stage ${stage.state}`} aria-current={current ? "step" : undefined}>
      <button type="button" className="ach-bpf-head" aria-expanded={open} aria-controls={open ? bodyId : undefined} onClick={toggle}>
        <span
          className={stage.complete ? "ach-bpf-mark done" : "ach-bpf-mark"}
          role="img"
          aria-label={state ? `${stage.index + 1}, ${state}` : String(stage.index + 1)}
        >
          {stage.complete ? "✓" : stage.index + 1}
        </span>
        <span className="ach-bpf-name">{stage.name}</span>
        {note && <span className="ach-bpf-note">{note}</span>}
      </button>
      {open && (
        <div className="ach-bpf-body" id={bodyId}>
          {stage.fields.map((f) => (
            <Field key={f.column} stage={stage.key} field={f} highlight={current && snapshot.showMissing} disabled={busy} version={version} send={send} />
          ))}
          {stage.fields.length === 0 && (
            <span className="ach-bpf-note">{stage.known ? "No fields in this stage." : "This stage is not in the BPF."}</span>
          )}
          {current && snapshot.message && (
            <div className="ach-bpf-error" role="alert">
              {snapshot.message}
            </div>
          )}
          {current && (actions.back || actions.next || actions.finish) && (
            <div className="ach-bpf-actions">
              {actions.back && (
                <button type="button" className="ach-bpf-button" disabled={busy} onClick={() => send({ kind: "move", move: { kind: "back" } })}>
                  ← Back
                </button>
              )}
              {actions.next && (
                <button type="button" className="ach-bpf-button primary" disabled={busy} onClick={() => send({ kind: "move", move: { kind: "next" } })}>
                  Next stage →
                </button>
              )}
              {actions.finish && (
                <button type="button" className="ach-bpf-button primary" disabled={busy} onClick={() => send({ kind: "finish" })}>
                  Finish
                </button>
              )}
            </div>
          )}
          {current && actions.reactivate && (
            <Reactivate reasons={snapshot.activeStatusReasons} initial={snapshot.defaultStatusReason} busy={busy} send={send} />
          )}
          {stage.canSetActive && (
            <button
              type="button"
              className="ach-bpf-button"
              disabled={busy}
              onClick={() => send({ kind: "move", move: { kind: "setActive", index: stage.index } })}
            >
              Set as active stage
            </button>
          )}
        </div>
      )}
    </li>
  );
}
