import type { Move } from "../core/process";

export type FieldInputType = "text" | "memo" | "number" | "choice" | "boolean" | "date" | "datetime" | "lookup";

/** date: YYYY-MM-DD. datetime: YYYY-MM-DDTHH:mm in the user's time. lookup: the row's display name. */
export type WireValue = string | number | boolean | null;

export interface FieldView {
  column: string;
  label: string;
  type: FieldInputType;
  value: WireValue;
  required: boolean;
  missing: boolean;
  readOnly: boolean;
  options?: { value: number; text: string }[];
  maxLength?: number;
  /** Shown under the field: a config problem, or a value the form refused. */
  error?: string;
}

export interface StageView {
  /** Position in the whole list. The same stage may appear twice in an edited traversed path. */
  index: number;
  key: string;
  name: string;
  state: "past" | "current" | "future";
  /** Shows the checkmark. */
  complete: boolean;
  /** False for a key in the traversed path that is not in the config. */
  known: boolean;
  fields: FieldView[];
  canSetActive: boolean;
}

/** Everything the pane draws. The pane holds no process logic of its own. */
export interface Snapshot {
  /** Problems that stop the process from working, or need an administrator. */
  problems: string[];
  /** Result of the last action, for example why Next was blocked. */
  message: string | null;
  stages: StageView[];
  position: number;
  total: number;
  completed: boolean;
  readOnly: boolean;
  busy: boolean;
  /** Highlight missing required fields (after a blocked Next or Finish). */
  showMissing: boolean;
  actions: { back: boolean; next: boolean; finish: boolean };
  debug: boolean;
}

export type Command =
  | { kind: "setValue"; column: string; value: WireValue }
  | { kind: "pickLookup"; column: string }
  | { kind: "move"; move: Move }
  | { kind: "finish" };

export type FormMessage = { type: "snapshot"; snapshot: Snapshot } | { type: "ping" } | { type: "closed" };
export type PaneMessage = { type: "hello" } | { type: "command"; command: Command };
