/** The configuration format, as written in `<name>.bpf.json`. */
export interface BPFConfig {
  primaryEntityLogicalName: string;
  columns: {
    activeStage: string;
    activeStageKey: string;
    traversedPath: string;
    bpfCompletedOn: string;
  };
  finish?: { deactivate: boolean; statusReason?: number };
  startStage: string;
  stages: StageConfig[];
}

export interface StageConfig {
  key: string;
  name: string;
  fields?: FieldConfig[];
  /** A stage key, null for the end of the BPF, or rules checked in order. */
  next: string | null | NextRule[];
}

export interface NextRule {
  /** Omitted only on the last rule, the "otherwise". */
  when?: Condition;
  goTo: string | null;
}

export interface FieldConfig {
  column: string;
  /** GUID of a system view. The lookup offers only its records. */
  view?: string;
  visibleWhen?: Condition | boolean;
  requiredWhen?: Condition | boolean;
}

export type Condition = { all: Condition[] } | { any: Condition[] } | { not: Condition } | Comparison;

export const OPERATORS = ["eq", "neq", "gt", "gte", "lt", "lte", "in", "contains", "beginsWith"] as const;
export type Operator = (typeof OPERATORS)[number];
export type Scalar = string | number | boolean;

export interface Comparison {
  column: string;
  op: Operator;
  value?: Scalar | null | Scalar[];
  otherColumn?: string;
}

/** A field's current value, normalised so conditions do not depend on the form API. */
export type FieldValue =
  | { kind: "text"; value: string | null }
  | { kind: "number"; value: number | null }
  | { kind: "choice"; value: number | null }
  | { kind: "boolean"; value: boolean | null }
  /** YYYY-MM-DD */
  | { kind: "date"; value: string | null }
  /** Milliseconds since the epoch. */
  | { kind: "datetime"; value: number | null }
  /** Row GUID. */
  | { kind: "lookup"; value: string | null }
  | { kind: "unsupported"; type: string };

export type FieldKind = Exclude<FieldValue["kind"], "unsupported">;

/** Returns undefined when the column is not on the form. */
export type ReadField = (column: string) => FieldValue | undefined;
