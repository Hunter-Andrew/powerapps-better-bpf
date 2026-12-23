import { ConditionError, evaluate } from "./conditions";
import { allColumns } from "./config";
import type { BPFConfig, Comparison, Condition, FieldKind, FieldValue, ReadField } from "./types";

export interface TableColumn {
  label: string;
  /** Null for types the BPF does not support. */
  kind: FieldKind | null;
  type: string;
  maxLength?: number;
  options?: number[];
}

/** A table as it is in the environment. */
export interface Table {
  columns: Map<string, TableColumn>;
  statusReasons: { value: number; state: number }[];
}

function comparisons(condition: Condition | boolean | undefined): Comparison[] {
  if (condition === undefined || typeof condition === "boolean") return [];
  if ("all" in condition) return condition.all.flatMap(comparisons);
  if ("any" in condition) return condition.any.flatMap(comparisons);
  if ("not" in condition) return comparisons(condition.not);
  return [condition];
}

/** Checks a valid config against the real table. Returns every problem found, each naming the bad entry. */
export function checkAgainstTable(config: BPFConfig, table: Table): string[] {
  const errors: string[] = [];
  const add = (message: string) => void (errors.includes(message) || errors.push(message));

  const known = (name: string): TableColumn | undefined => {
    const column = table.columns.get(name);
    if (column) return column;
    const lower = name.toLowerCase();
    const hint = table.columns.has(lower) ? ` Use the logical name, "${lower}".` : "";
    add(`Column "${name}" does not exist on "${config.primaryEntityLogicalName}".${hint}`);
    return undefined;
  };
  allColumns(config).forEach(known);

  // Values are left empty: conditions check their types before they look at the values.
  const read: ReadField = (name) => {
    const column = table.columns.get(name);
    return column && ((column.kind ? { kind: column.kind, value: null } : { kind: "unsupported", type: column.type }) as FieldValue);
  };
  const checkCondition = (where: string, condition: Condition | boolean | undefined) => {
    for (const comparison of comparisons(condition)) {
      const column = table.columns.get(comparison.column);
      if (!column || (comparison.otherColumn && !table.columns.has(comparison.otherColumn))) continue; // Already reported.
      try {
        evaluate(comparison, read);
      } catch (e) {
        if (!(e instanceof ConditionError)) throw e;
        add(`${where}: ${e.message}`);
        continue;
      }
      if (!column.options || comparison.value === undefined || comparison.value === null) continue;
      for (const value of [comparison.value].flat())
        if (typeof value === "number" && !column.options.includes(value)) add(`${where}: ${value} is not one of the choices of "${comparison.column}".`);
    }
  };

  for (const stage of config.stages) {
    for (const field of stage.fields ?? []) {
      const where = `Stage "${stage.key}", field "${field.column}"`;
      const column = table.columns.get(field.column);
      if (column && !column.kind) add(`${where}: columns of type ${column.type} cannot be shown in the BPF.`);
      checkCondition(`${where}, visibleWhen`, field.visibleWhen);
      checkCondition(`${where}, requiredWhen`, field.requiredWhen);
    }
    if (Array.isArray(stage.next)) stage.next.forEach((rule, i) => checkCondition(`Stage "${stage.key}", next[${i}]`, rule.when));
  }

  const holds = (name: keyof BPFConfig["columns"], types: string[], longest = 0, what = "") => {
    const column = table.columns.get(config.columns[name]);
    if (!column) return;
    const at = `"${name}" column "${config.columns[name]}"`;
    if (!types.includes(column.type)) add(`${at} must be ${types.join(" or ")}, not ${column.type}.`);
    else if (column.maxLength !== undefined && column.maxLength < longest) add(`${at} holds ${column.maxLength} characters, but ${what} needs ${longest}.`);
  };
  const longest = (texts: string[]) => Math.max(...texts.map((t) => t.length));
  const keys = config.stages.map((s) => s.key);
  holds("activeStage", ["String"], longest(config.stages.map((s) => s.name)), "the longest stage name");
  holds("activeStageKey", ["String"], longest(keys), "the longest stage key");
  holds("traversedPath", ["Memo", "String"], keys.join(",").length, "a path through every stage");
  holds("bpfCompletedOn", ["DateTime"]);

  const status = config.finish?.statusReason;
  if (config.finish?.deactivate && status !== undefined) {
    const reason = table.statusReasons.find((r) => r.value === status);
    if (!reason) add(`finish: status reason ${status} does not exist on "${config.primaryEntityLogicalName}".`);
    else if (reason.state === 0) add(`finish: status reason ${status} is an active one. Finish needs an inactive one.`);
  }
  return errors;
}
