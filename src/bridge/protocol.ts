import type { Move } from "../core/bpf";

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
  /** False for a column that may be changed but never emptied, such as the owner. */
  canClear: boolean;
  /** For a lookup that can point to several tables: which one the chosen row is in, such as "Team". */
  tableName?: string;
  /** Name of the field's control on the form, if the user can see it there. */
  formControl?: string;
  /** The lookup offers only the records of a view set in the config. */
  hasView?: boolean;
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

/** Everything the panel draws. The panel holds no BPF logic of its own. */
export interface Snapshot {
  /** Problems that stop the BPF from working, or need an administrator. */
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
  actions: { back: boolean; next: boolean; finish: boolean; reactivate: boolean };
  /** Status reasons to choose from when reactivating. Empty when there is no choice to make. */
  activeStatusReasons: { value: number; text: string }[];
  defaultStatusReason: number | null;
  debug: boolean;
}

export type Command =
  | { kind: "setValue"; column: string; value: WireValue }
  /** stage: its key, as the same column can have another view in another stage. all: open on all records, instead of the recent ones. */
  | { kind: "pickLookup"; stage: string; column: string; all: boolean }
  /** Go to the field on the form. */
  | { kind: "locate"; column: string }
  | { kind: "move"; move: Move }
  | { kind: "finish" }
  | { kind: "reactivate"; statusReason: number | null };

export type FormMessage = { type: "snapshot"; snapshot: Snapshot } | { type: "ping" } | { type: "closed" };
/** Sent by every panel of the form: there is one on each form tab the BPF is placed on. */
export type PanelMessage = { type: "hello" } | { type: "alive" } | { type: "command"; command: Command };
