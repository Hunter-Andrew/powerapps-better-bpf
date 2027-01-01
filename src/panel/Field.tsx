import * as React from "react";
import type { Command, FieldView, WireValue } from "../bridge/protocol";
import { spotlight } from "./spotlight";

interface Props {
  stage: string;
  field: FieldView;
  highlight: boolean;
  disabled: boolean;
  version: number;
  send(command: Command): void;
}

export function Field({ stage, field, highlight, disabled, version, send }: Props): React.ReactElement {
  const id = React.useId();
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const bad = Boolean(field.error) || (highlight && field.missing);
  const locked = disabled || field.readOnly;
  const set = (value: WireValue) => send({ kind: "setValue", column: field.column, value });

  const common = {
    id,
    disabled: locked,
    className: bad ? "ach-bpf-input bad" : "ach-bpf-input",
    "aria-labelledby": labelId,
    "aria-required": field.required || undefined,
    "aria-invalid": bad || undefined,
    "aria-describedby": field.error ? errorId : undefined,
  };

  let control: React.ReactElement;
  if (field.type === "lookup") {
    const { "aria-required": _, "aria-invalid": __, className, ...button } = common;
    const everything = field.hasView ? "Records in the view" : "All records";
    const pick = (all: boolean) => send({ kind: "pickLookup", stage, column: field.column, all });
    control = (
      <span className="ach-bpf-lookup">
        <span className={locked ? `${className} locked` : className}>
          {/* A button cannot carry aria-required, so the state is part of its name. */}
          <button {...button} type="button" className="ach-bpf-lookup-open" aria-labelledby={`${labelId} ${id}`} onClick={() => pick(false)}>
            <span className="ach-bpf-lookup-name">{field.value === null ? "Select a record" : String(field.value)}</span>
            {field.tableName && <span className="ach-bpf-note">{field.tableName}</span>}
          </button>
          {!locked && (
            <button type="button" className="ach-bpf-lookup-all" title={everything} aria-label={`${field.label}: ${everything.toLowerCase()}`} onClick={() => pick(true)}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                <circle cx="6.5" cy="6.5" r="4.75" />
                <path d="M10 10l4.5 4.5" />
              </svg>
            </button>
          )}
        </span>
        {field.value !== null && field.canClear && !locked && (
          <button type="button" className="ach-bpf-button square" aria-label={`Clear ${field.label}`} onClick={() => set(null)}>
            ✕
          </button>
        )}
      </span>
    );
  } else if (field.type === "choice" || field.type === "boolean") {
    const isBoolean = field.type === "boolean";
    const options = field.options?.length ? field.options : isBoolean ? [{ value: 0, text: "No" }, { value: 1, text: "Yes" }] : [];
    const value = field.value === null ? "" : String(Number(field.value));
    control = (
      <select
        {...common}
        value={value}
        onChange={(e) => set(e.target.value === "" ? null : isBoolean ? e.target.value === "1" : Number(e.target.value))}
      >
        {(!isBoolean || value === "") && <option value="">---</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.text}
          </option>
        ))}
      </select>
    );
  } else control = <TypedInput field={field} version={version} common={common} set={set} />;

  const { formControl } = field;
  const locate = () => {
    send({ kind: "locate", column: field.column });
    spotlight(formControl as string);
  };
  // A label must not have a button in it, so the control is tied to it by aria-labelledby instead.
  const Label = formControl ? "span" : "label";

  return (
    <div className="ach-bpf-field">
      <Label id={labelId} className="ach-bpf-label" {...(!formControl && { htmlFor: id })}>
        {formControl ? (
          <button type="button" className="ach-bpf-locate" title="Show on the form" onClick={locate}>
            {field.label}
          </button>
        ) : (
          field.label
        )}
        {field.required && (
          <>
            {" "}
            <span className="ach-bpf-star" aria-hidden="true">
              *
            </span>
            {field.type === "lookup" && <span style={{ position: "absolute", clip: "rect(0 0 0 0)", width: 1, height: 1, overflow: "hidden" }}>required</span>}
          </>
        )}
      </Label>
      {control}
      {field.error && (
        <div id={errorId} className="ach-bpf-error">
          {field.error}
        </div>
      )}
    </div>
  );
}

interface TypedInputProps {
  field: FieldView;
  version: number;
  common: React.InputHTMLAttributes<HTMLInputElement> & React.TextareaHTMLAttributes<HTMLTextAreaElement>;
  set(value: WireValue): void;
}

/** Keeps what the user is typing locally and sends it on leaving the field, as the form itself does. */
function TypedInput({ field, version, common, set }: TypedInputProps): React.ReactElement {
  const fromForm = field.value === null ? "" : String(field.value);
  const [draft, setDraft] = React.useState<string | null>(null);
  const focused = React.useRef(false);

  // The form has answered, so show its value, unless the user is typing again.
  React.useEffect(() => {
    if (!focused.current) setDraft(null);
  }, [version]);

  const commit = (element: HTMLInputElement | HTMLTextAreaElement) => {
    if (draft === null) return;
    // A number or date the browser cannot read arrives as "", which must not clear the field.
    if (element.validity.badInput) return setDraft(null);
    if (draft === fromForm) return setDraft(null);
    set(draft === "" ? null : field.type === "number" ? Number(draft) : draft);
  };
  const events = {
    value: draft ?? fromForm,
    onFocus: () => void (focused.current = true),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      focused.current = false;
      commit(e.target);
    },
  };

  if (field.type === "memo") return <textarea {...common} {...events} maxLength={field.maxLength} />;
  const type = { number: "number", date: "date", datetime: "datetime-local" }[field.type as string] ?? "text";
  return (
    <input
      {...common}
      {...events}
      type={type}
      step={type === "number" ? "any" : undefined}
      maxLength={type === "text" ? field.maxLength : undefined}
      placeholder={type === "text" || type === "number" ? "---" : undefined}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit(e.currentTarget);
      }}
    />
  );
}
