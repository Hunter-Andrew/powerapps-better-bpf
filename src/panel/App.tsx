import * as React from "react";
import type { Command, Snapshot, StageView } from "../bridge/protocol";
import type { PanelClient } from "./client";
import { Field } from "./Field";
import { styles } from "./styles";

/** Below this many pixels only the stage numbers are drawn. */
const NARROW = 140;

export function App({ client, host }: { client: PanelClient; host: string }): React.ReactElement {
  const state = React.useSyncExternalStore(client.subscribe, client.getState);
  const { snapshot, status } = state;
  const root = React.useRef<HTMLDivElement>(null);
  const connected = snapshot !== null;
  const [width, setWidth] = React.useState(0);
  const narrow = width > 0 && width < NARROW;
  React.useEffect(() => {
    if (!connected || !root.current) return;
    const element = root.current;
    const observer = new ResizeObserver(() => {
      setWidth(element.offsetWidth);
      client.reportWidth(element.offsetWidth);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [client, connected]);
  const debug = status === "unreachable" || snapshot?.debug;
  return (
    <div className="ach-bpf-panel" data-ach-bpf-session={client.session}>
      <div className={narrow ? "ach-bpf narrow" : "ach-bpf"} ref={root}>
        <style>{styles}</style>
        <h2>BPF</h2>
        {snapshot ? (
          <Stages snapshot={snapshot} version={state.version} send={client.send} onOpenChange={client.setStageOpen} />
        ) : (
          <p className="ach-bpf-summary" role="status">
            {status === "connecting" && "Loading…"}
            {status === "closed" && "No record is open."}
            {status === "unreachable" && "The panel cannot reach the form. Refresh the page. If this keeps happening, send the details below to your administrator."}
          </p>
        )}
        {debug && (
          <div className="ach-bpf-debug">
            host: {host}
            <br />
            origin: {location.origin}
            <br />
            framed: {String(window !== window.parent)}
            <br />
            session: {client.session}
            <br />
            status: {status}
          </div>
        )}
      </div>
      {connected && <Handle width={width} resize={client.resize} />}
    </div>
  );
}

const KEY_STEP = 20;

/** The panel's left edge. Unlike the app's own edge, it can go below the app's minimum width. */
function Handle({ width, resize }: { width: number; resize(by: number, done: boolean): void }): React.ReactElement {
  const start = React.useRef<number | null>(null);
  // Screen positions, because the panel itself moves while it is dragged.
  const end = (e: React.PointerEvent) => {
    if (start.current === null) return;
    resize(start.current - e.screenX, true);
    start.current = null;
  };
  return (
    <div
      className="ach-bpf-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label="Panel width"
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = e.screenX;
      }}
      onPointerMove={(e) => start.current !== null && resize(start.current - e.screenX, false)}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        resize(e.key === "ArrowLeft" ? KEY_STEP : -KEY_STEP, true);
      }}
    />
  );
}

interface StagesProps {
  snapshot: Snapshot;
  version: number;
  send(command: Command): void;
  onOpenChange(open: boolean): void;
}

function Stages({ snapshot, version, send, onOpenChange }: StagesProps): React.ReactElement {
  const { stages, position, total, completed } = snapshot;
  const [open, setOpen] = React.useState<{ index: number; key: string } | null>(null);

  // After a stage move every stage starts collapsed again.
  const place = `${position}/${stages[position - 1]?.key}/${completed}`;
  const [shownPlace, setShownPlace] = React.useState(place);
  if (place !== shownPlace) {
    setShownPlace(place);
    setOpen(null);
  }

  // A stage that has dropped out of the path is no longer drawn, so it does not count as open.
  const anyOpen = stages.some((s) => s.index === open?.index && s.key === open.key);
  React.useEffect(() => onOpenChange(anyOpen), [anyOpen, onOpenChange]);

  return (
    <>
      {total > 0 && (
        <div className="ach-bpf-summary" role="status">
          {completed ? "Complete" : `Stage ${position} of ${total}`}
          {snapshot.readOnly && " (read-only)"}
        </div>
      )}
      {snapshot.problems.length > 0 && (
        <div className="ach-bpf-problems" role="alert" title={snapshot.problems.join("\n")}>
          {snapshot.problems.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      )}
      {snapshot.message && open?.index !== position - 1 && (
        <div className="ach-bpf-problems" role="alert" title={snapshot.message}>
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
      <button type="button" className="ach-bpf-head" title={stage.name} aria-expanded={open} aria-controls={open ? bodyId : undefined} onClick={toggle}>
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
            <Field key={f.column} field={f} highlight={current && snapshot.showMissing} disabled={busy} version={version} send={send} />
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
