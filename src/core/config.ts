import { columnsIn, GUID } from "./conditions";
import { OPERATORS, type BPFConfig, type StageConfig } from "./types";

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const isScalar = (v: unknown) => typeof v === "string" || typeof v === "boolean" || Number.isFinite(v);

/**
 * Checks a config and returns every problem found, each naming the bad entry.
 * Used by the build step and again at runtime. Unknown properties are errors:
 * a misspelt "requiredWhen" would otherwise silently drop a requirement.
 * "comment" is allowed in every object and ignored.
 */
export function validateConfig(input: unknown): string[] {
  const errors: string[] = [];
  const add = (where: string, message: string): void => {
    errors.push(`${where}: ${message}`);
  };

  const only = (where: string, value: Json, allowed: string[]) => {
    for (const key of Object.keys(value)) if (key !== "comment" && !allowed.includes(key)) add(where, `unknown property "${key}"`);
  };

  const checkCondition = (where: string, value: unknown): void => {
    if (!isObject(value)) return add(where, "must be a condition");
    for (const group of ["all", "any"] as const) {
      if (group in value) {
        only(where, value, [group]);
        const parts = value[group];
        if (!Array.isArray(parts) || parts.length === 0) return add(where, `"${group}" must be a list with at least one condition`);
        return parts.forEach((part, i) => checkCondition(`${where}.${group}[${i}]`, part));
      }
    }
    if ("not" in value) {
      only(where, value, ["not"]);
      return checkCondition(`${where}.not`, value.not);
    }
    only(where, value, ["column", "op", "value", "otherColumn"]);
    if (!isText(value.column)) add(where, `"column" is missing`);
    const op = value.op as string;
    if (!OPERATORS.includes(op as never)) return add(where, `"op" must be one of ${OPERATORS.join(", ")}`);
    const hasValue = "value" in value;
    if (hasValue === "otherColumn" in value) return add(where, `needs exactly one of "value" or "otherColumn"`);
    if (!hasValue) {
      if (!isText(value.otherColumn)) add(where, `"otherColumn" must be a column name`);
      if (op === "in") add(where, `"in" needs "value", a list`);
    } else if (op === "in") {
      if (!Array.isArray(value.value) || value.value.length === 0 || !value.value.every(isScalar))
        add(where, `"in" needs "value" to be a list with at least one value`);
    } else if (value.value === null) {
      if (op !== "eq" && op !== "neq") add(where, `null can only be used with "eq" or "neq"`);
    } else if (!isScalar(value.value)) add(where, `"value" must be text, a number, true, false or null`);
  };

  if (!isObject(input)) return ["config: must be an object"];
  only("config", input, ["$schema", "primaryEntityLogicalName", "columns", "finish", "startStage", "stages"]);
  if (!isText(input.primaryEntityLogicalName)) add("config", `"primaryEntityLogicalName" is missing`);

  const columnNames = ["activeStage", "activeStageKey", "traversedPath", "bpfCompletedOn"];
  if (!isObject(input.columns)) add("columns", "is missing");
  else {
    only("columns", input.columns, columnNames);
    for (const name of columnNames) if (!isText(input.columns[name])) add("columns", `"${name}" is missing`);
    const used = columnNames.map((n) => (input.columns as Json)[n]).filter(isText);
    if (new Set(used).size !== used.length) add("columns", "the same column is used more than once");
  }

  if (input.finish !== undefined) {
    if (!isObject(input.finish)) add("finish", "must be an object");
    else {
      only("finish", input.finish, ["deactivate", "statusReason"]);
      if (typeof input.finish.deactivate !== "boolean") add("finish", `"deactivate" must be true or false`);
      if (input.finish.deactivate === true && !Number.isInteger(input.finish.statusReason))
        add("finish", `"statusReason" must be a whole number when "deactivate" is true`);
      if (input.finish.statusReason !== undefined && !Number.isInteger(input.finish.statusReason))
        add("finish", `"statusReason" must be a whole number`);
    }
  }

  if (!Array.isArray(input.stages) || input.stages.length === 0) return [...errors, "stages: must be a list with at least one stage"];

  const own = isObject(input.columns) ? columnNames.map((n) => (input.columns as Json)[n]) : [];
  const keys = new Set<string>();
  const targets = new Map<string, string[]>();
  input.stages.forEach((stage: unknown, i) => {
    let where = `stages[${i}]`;
    if (!isObject(stage)) return add(where, "must be an object");
    if (isText(stage.key)) where = `stage "${stage.key}"`;
    only(where, stage, ["key", "name", "fields", "next"]);
    if (!isText(stage.key)) add(where, `"key" is missing`);
    else {
      if (/[,\s]/.test(stage.key)) add(where, `"key" must not contain commas or spaces`);
      if (keys.has(stage.key)) add(where, "this key is used by more than one stage");
      keys.add(stage.key);
    }
    if (!isText(stage.name)) add(where, `"name" is missing`);

    if (stage.fields !== undefined) {
      if (!Array.isArray(stage.fields)) add(where, `"fields" must be a list`);
      else {
        const seen = new Set<string>();
        stage.fields.forEach((field: unknown, f) => {
          let at = `${where}, fields[${f}]`;
          if (!isObject(field)) return add(at, "must be an object");
          if (isText(field.column)) {
            at = `${where}, field "${field.column}"`;
            if (seen.has(field.column)) add(at, "is listed more than once in this stage");
            seen.add(field.column);
            if (own.includes(field.column)) add(at, `is one of the BPF's own "columns", which only the stage buttons may change`);
          } else add(at, `"column" is missing`);
          only(at, field, ["column", "view", "visibleWhen", "requiredWhen"]);
          if (field.view !== undefined && !(isText(field.view) && GUID.test(field.view))) add(at, `"view" must be the GUID of a view`);
          for (const rule of ["visibleWhen", "requiredWhen"])
            if (field[rule] !== undefined && typeof field[rule] !== "boolean") checkCondition(`${at}, ${rule}`, field[rule]);
        });
      }
    }

    const goTo: string[] = [];
    const target = (at: string, value: unknown) => {
      if (value === null) return;
      if (isText(value)) goTo.push(value);
      else add(at, "must be a stage key, or null for the end");
    };
    if (!("next" in stage)) add(where, `"next" is missing (use null for the last stage)`);
    else if (Array.isArray(stage.next)) {
      const rules = stage.next as unknown[];
      if (rules.length === 0) add(where, `"next" must have at least one rule`);
      rules.forEach((rule, r) => {
        const at = `${where}, next[${r}]`;
        if (!isObject(rule)) return add(at, "must be an object");
        only(at, rule, ["when", "goTo"]);
        const last = r === rules.length - 1;
        if (last && "when" in rule) add(at, `the last rule must have no "when"; it is the "otherwise"`);
        if (!last && !("when" in rule)) add(at, `only the last rule may leave out "when"`);
        if ("when" in rule) checkCondition(`${at}, when`, rule.when);
        target(`${at}, goTo`, rule.goTo);
      });
    } else target(`${where}, next`, stage.next);
    if (isText(stage.key)) targets.set(stage.key, goTo);
  });

  for (const [from, list] of targets)
    for (const to of new Set(list)) if (!keys.has(to)) add(`stage "${from}"`, `leads to "${to}", which does not exist`);

  if (!isText(input.startStage)) add("config", `"startStage" is missing`);
  else if (!keys.has(input.startStage)) add("config", `"startStage" is "${input.startStage}", which does not exist`);
  else {
    const reached = new Set<string>();
    const visit = (key: string, trail: string[]): void => {
      if (trail.includes(key)) {
        const loop = [...trail.slice(trail.indexOf(key)), key].join(" -> ");
        const message = `stages: loop back on themselves: ${loop}`;
        if (!errors.includes(message)) errors.push(message);
        return;
      }
      if (reached.has(key)) return;
      for (const to of targets.get(key) ?? []) visit(to, [...trail, key]);
      reached.add(key);
    };
    visit(input.startStage, []);
    for (const key of keys) if (!reached.has(key)) add(`stage "${key}"`, "can never be reached from the start stage");
  }
  return errors;
}

export function findStage(config: BPFConfig, key: string): StageConfig | undefined {
  return config.stages.find((s) => s.key === key);
}

/** The four columns that hold where a record is. */
export function bpfColumns({ columns }: BPFConfig): string[] {
  return [columns.activeStage, columns.activeStageKey, columns.traversedPath, columns.bpfCompletedOn];
}

/** Every column the config refers to. */
export function allColumns(config: BPFConfig): string[] {
  const names = new Set<string>(bpfColumns(config));
  for (const stage of config.stages) {
    for (const field of stage.fields ?? [])
      [field.column, ...columnsIn(field.visibleWhen), ...columnsIn(field.requiredWhen)].forEach((c) => names.add(c));
    if (Array.isArray(stage.next)) stage.next.flatMap((r) => columnsIn(r.when)).forEach((c) => names.add(c));
  }
  return [...names];
}
