import { matchingRule, pathAhead, stageFields, type FieldState } from "../core/bpf";
import { comparisonsIn, ConditionError, DATE, DATE_TIME_WITH_ZONE, GUID, normaliseGuid } from "../core/conditions";
import { findStage } from "../core/config";
import type { Table } from "../core/table";
import type { BPFConfig, Comparison, FieldKind, FieldValue, ReadField, Scalar, StageConfig } from "../core/types";

export function allComparisons(config: BPFConfig): Comparison[] {
  return config.stages.flatMap((s) => [
    ...(s.fields ?? []).flatMap((f) => [...comparisonsIn(f.visibleWhen), ...comparisonsIn(f.requiredWhen)]),
    ...(Array.isArray(s.next) ? s.next.flatMap((r) => comparisonsIn(r.when)) : []),
  ]);
}

const values = (c: Comparison): Scalar[] => [c.value ?? []].flat() as Scalar[];

function kindOf(c: Comparison): FieldKind | undefined {
  if (c.op === "contains" || c.op === "beginsWith") return "text";
  const [value] = values(c);
  if (value === undefined) return undefined;
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  if (GUID.test(value)) return "lookup";
  if (DATE.test(value)) return "date";
  return DATE_TIME_WITH_ZONE.test(value) ? "datetime" : "text";
}

/** The type of every column used in a condition: from the table if known, otherwise judged by what it is compared with. */
export function conditionKinds(config: BPFConfig, table: Table | null): Map<string, FieldKind | null> {
  const comparisons = allComparisons(config);
  const names = [...new Set(comparisons.flatMap((c) => [c.column, ...(c.otherColumn ? [c.otherColumn] : [])]))];
  const kinds = new Map<string, FieldKind | null>();
  for (const name of names) {
    const known = table?.columns.get(name)?.kind;
    if (known !== undefined) kinds.set(name, known);
  }
  for (const c of comparisons) {
    const kind = kindOf(c);
    if (kind && !kinds.has(c.column)) kinds.set(c.column, kind);
  }
  // Two columns compared with each other have the same type.
  for (const _pass of names)
    for (const { column, otherColumn } of comparisons) {
      if (!otherColumn) continue;
      if (!kinds.has(column) && kinds.has(otherColumn)) kinds.set(column, kinds.get(otherColumn) as FieldKind | null);
      if (!kinds.has(otherColumn) && kinds.has(column)) kinds.set(otherColumn, kinds.get(column) as FieldKind | null);
    }
  return new Map(names.map((n) => [n, kinds.has(n) ? (kinds.get(n) as FieldKind | null) : "text"]));
}

/** Rows to offer for a lookup: those its conditions name, and two unnamed ones to compare columns with. */
export const UNNAMED_ROWS = ["00000000-0000-0000-0000-00000000000a", "00000000-0000-0000-0000-00000000000b"];
export function rowsFor(config: BPFConfig, column: string): string[] {
  const comparisons = allComparisons(config);
  const linked = comparisons.flatMap((c) => (c.column === column ? [c.otherColumn] : c.otherColumn === column ? [c.column] : []));
  const named = comparisons.filter((c) => c.column === column || linked.includes(c.column)).flatMap(values);
  return [...new Set(named.filter((v): v is string => typeof v === "string" && GUID.test(v)).map(normaliseGuid))];
}

/** Reads what was typed as if it were on the form. */
export function readTyped(typed: Record<string, string>, kinds: Map<string, FieldKind | null>): ReadField {
  return (column) => {
    const kind = kinds.get(column);
    if (kind === null) return { kind: "unsupported", type: "unsupported" };
    const text = typed[column] ?? "";
    if (!kind || text === "") return { kind: kind ?? "text", value: null } as FieldValue;
    switch (kind) {
      case "number":
      case "choice":
        return { kind, value: Number(text) };
      case "boolean":
        return { kind, value: text === "true" };
      case "datetime":
        return { kind, value: new Date(text).getTime() };
      default:
        return { kind, value: text };
    }
  };
}

export interface Trial {
  stages: StageConfig[];
  /** The rule taken out of each stage on the path. */
  rules: Map<string, number>;
  /** Fields that would show, by stage key and column. */
  fields: Map<string, Map<string, FieldState>>;
  error?: string;
}

/** The path a new record with these values would take, by the same rules as the panel. */
export function tryOut(config: BPFConfig, read: ReadField): Trial {
  const start = findStage(config, config.startStage) as StageConfig;
  const ahead = pathAhead(config, start, read);
  const stages = [start, ...ahead.stages];
  const rules = new Map<string, number>();
  for (const stage of stages) {
    try {
      rules.set(stage.key, matchingRule(stage, read));
    } catch (e) {
      if (!(e instanceof ConditionError)) throw e; // pathAhead already reports it.
    }
  }
  // A column's type may be a guess here, so whether its view fits is left to the check against the table.
  const withoutViews = (s: StageConfig): StageConfig => ({ ...s, fields: s.fields?.map((f) => ({ ...f, view: undefined })) });
  const fields = new Map(config.stages.map((s) => [s.key, new Map(stageFields(withoutViews(s), read).map((f) => [f.column, f]))]));
  return { stages, rules, fields, error: ahead.error };
}
