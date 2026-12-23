import * as React from "react";
import { createRoot } from "react-dom/client";
import { readRowNames, readTable } from "../check/environment";
import { validateConfig } from "../core/config";
import { checkAgainstTable, type Table } from "../core/table";
import type { BPFConfig } from "../core/types";
import { Diagram, reachesEnd } from "./Diagram";
import { allComparisons, conditionKinds, readTyped, rowsFor, tryOut, UNNAMED_ROWS, type Trial } from "./trial";
import { columnName, commentOf, rowName, type Names } from "./wording";

interface Loaded {
  file: string;
  config: BPFConfig;
  names: Omit<Names, "raw">;
  /** Why display names are missing. */
  note: string | null;
  mismatches: string[];
}

class Problems extends Error {
  constructor(
    readonly title: string,
    readonly items: string[],
  ) {
    super(title);
  }
}

async function load(file: File): Promise<Loaded> {
  let config: BPFConfig;
  try {
    config = JSON.parse(await file.text());
  } catch (e) {
    throw new Problems("This file is not valid JSON", [(e as Error).message]);
  }
  const problems = validateConfig(config);
  if (problems.length) throw new Problems("Fix these, then choose the file again", problems);

  let table: Table | null = null;
  let note: string | null = null;
  if (location.protocol === "file:") note = "Showing logical names. Open this page in your environment to see display names.";
  else
    try {
      table = await readTable(config.primaryEntityLogicalName);
    } catch (e) {
      note = `Showing logical names. ${(e as Error).message}`;
    }
  const kinds = conditionKinds(config, table);
  const ids = allComparisons(config).flatMap((c) =>
    kinds.get(c.column) === "lookup" ? [c.value ?? []].flat().map((id) => ({ column: c.column, id: String(id) })) : [],
  );
  const rows = table ? await readRowNames(config.primaryEntityLogicalName, ids) : new Map<string, string>();
  return { file: file.name, config, names: { table, rows, kinds }, note, mismatches: table ? checkAgainstTable(config, table) : [] };
}

function List({ title, items }: { title: string; items: string[] }): React.ReactElement {
  return (
    <div className="problems" role="alert">
      <b>{title}</b>
      <ul>
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}

function Page(): React.ReactElement {
  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const [failure, setFailure] = React.useState<Problems | null>(null);
  const [reading, setReading] = React.useState(false);

  const choose = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (!file) return;
    setReading(true);
    setLoaded(null);
    setFailure(null);
    try {
      setLoaded(await load(file));
    } catch (e) {
      setFailure(e instanceof Problems ? e : new Problems("The diagram could not be made", [(e as Error).message]));
    }
    setReading(false);
    input.value = ""; // So that the same file can be chosen again after a change.
  };

  return (
    <>
      <h1>BPF diagram</h1>
      <p>
        Draws the stages and paths of a <code>.bpf.json</code> file. It changes nothing.
      </p>
      <p>
        <label>
          Config file: <input type="file" accept=".json" disabled={reading} onChange={(e) => void choose(e.target)} />
        </label>
      </p>
      <div aria-live="polite">{reading && "Reading…"}</div>
      {failure && <List title={failure.title} items={failure.items} />}
      {loaded && <View {...loaded} />}
    </>
  );
}

function View({ file, config, names: known, note, mismatches }: Loaded): React.ReactElement {
  const [showFields, setShowFields] = React.useState(true);
  const [showComments, setShowComments] = React.useState(true);
  const [raw, setRaw] = React.useState(false);
  const [fit, setFit] = React.useState(false);
  const [trying, setTrying] = React.useState(false);
  const [typed, setTyped] = React.useState<Record<string, string>>({});

  const names: Names = { ...known, raw };
  const trial = trying ? tryOut(config, readTyped(typed, known.kinds)) : null;
  const toggle = (text: string, on: boolean, set: (on: boolean) => void) => (
    <label>
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /> {text}
    </label>
  );
  const comments = showComments ? [commentOf(config), commentOf(config.columns)].filter((c) => c !== null) : [];
  return (
    <>
      <p>
        <b>{file}</b>, for the table <code>{config.primaryEntityLogicalName}</code>. {note}
      </p>
      {mismatches.length > 0 && <List title="The config does not match the table, so parts of the diagram may be wrong" items={mismatches} />}
      {comments.map((c, i) => (
        <div key={i} className="comment">
          {c}
        </div>
      ))}
      <div className="switches">
        {toggle("Fields", showFields, setShowFields)}
        {toggle("Comments", showComments, setShowComments)}
        {toggle("Logical names and raw values", raw, setRaw)}
        {toggle("Fit to window", fit, setFit)}
        {toggle("Try out values", trying, setTrying)}
      </div>
      <div className="work">
        {trial && <TryOut config={config} names={names} typed={typed} setTyped={setTyped} trial={trial} />}
        <Diagram config={config} names={names} showFields={showFields} showComments={showComments} fit={fit} trial={trial} />
      </div>
    </>
  );
}

interface TryOutProps {
  config: BPFConfig;
  names: Names;
  typed: Record<string, string>;
  setTyped(typed: Record<string, string>): void;
  trial: Trial;
}

function TryOut({ config, names, typed, setTyped, trial }: TryOutProps): React.ReactElement {
  const columns = [...names.kinds.keys()];
  return (
    <aside aria-label="Try out values">
      <p className="path" role="status">
        <b>Path:</b> {[...trial.stages.map((s) => s.name), ...(reachesEnd(trial) ? ["End"] : [])].join(" → ")}
      </p>
      {trial.error && <p className="bad">{trial.error}</p>}
      <p className="rule">{columns.length ? "The path a new record would take if it had these values throughout." : "This BPF has no conditions, so every record takes the same path."}</p>
      {columns.map((column) => (
        <Value key={column} config={config} names={names} column={column} text={typed[column] ?? ""} set={(text) => setTyped({ ...typed, [column]: text })} />
      ))}
      {columns.length > 0 && (
        <button type="button" onClick={() => setTyped({})}>
          Clear all
        </button>
      )}
    </aside>
  );
}

interface ValueProps {
  config: BPFConfig;
  names: Names;
  column: string;
  text: string;
  set(text: string): void;
}

function Value({ config, names, column, text, set }: ValueProps): React.ReactElement {
  const id = React.useId();
  const kind = names.kinds.get(column);
  let choices: [string, string][] | null = null;
  if (kind === "boolean") choices = [["true", names.raw ? "true" : "Yes"], ["false", names.raw ? "false" : "No"]];
  if (kind === "choice") {
    const labels = names.table?.columns.get(column)?.optionLabels;
    if (labels) choices = [...labels].map(([value, label]) => [String(value), names.raw ? String(value) : label]);
  }
  if (kind === "lookup") choices = [...rowsFor(config, column).map((row): [string, string] => [row, rowName(names, row)]), [UNNAMED_ROWS[0], "Another row (A)"], [UNNAMED_ROWS[1], "Another row (B)"]];
  const type = { number: "number", choice: "number", date: "date", datetime: "datetime-local" }[kind as string] ?? "text";
  return (
    <div className="value">
      <label htmlFor={id}>{columnName(names, column)}</label>
      {kind === null ? (
        <span className="bad">Conditions do not support this column's type.</span>
      ) : choices ? (
        <select id={id} value={text} onChange={(e) => set(e.target.value)}>
          <option value="">(empty)</option>
          {choices.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      ) : (
        <input id={id} type={type} step={type === "number" ? "any" : undefined} value={text} onChange={(e) => set(e.target.value)} />
      )}
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<Page />);
