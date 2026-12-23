import type { Comparison, Condition, FieldKind, FieldValue, Operator, ReadField, Scalar } from "./types";

/** A condition that cannot be evaluated. Callers must show it, never treat it as false. */
export class ConditionError extends Error {}

const ALLOWED: Record<FieldKind, readonly Operator[]> = {
  text: ["eq", "neq", "in", "contains", "beginsWith"],
  number: ["eq", "neq", "gt", "gte", "lt", "lte", "in"],
  choice: ["eq", "neq", "in"],
  boolean: ["eq", "neq"],
  date: ["eq", "neq", "gt", "gte", "lt", "lte"],
  datetime: ["eq", "neq", "gt", "gte", "lt", "lte"],
  lookup: ["eq", "neq", "in"],
};

type Known = Exclude<FieldValue, { kind: "unsupported" }>;

export function normaliseGuid(id: string): string {
  return id.replace(/[{}]/g, "").toLowerCase();
}

export const GUID = /^\{?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\}?$/i;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const DATE_TIME_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export function isEmpty(field: FieldValue): boolean {
  if (field.kind === "unsupported") return false;
  if (field.value === null) return true;
  return field.kind === "text" && field.value.trim() === "";
}

function isRealDate(text: string): boolean {
  if (!DATE.test(text)) return false;
  const parsed = new Date(`${text}T00:00:00Z`);
  return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text;
}

function localDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number, width = 2) => String(n).padStart(width, "0");
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function read(column: string, readField: ReadField): Known {
  const field = readField(column);
  if (!field) throw new ConditionError(`Column "${column}" is used in a condition but is not on the form.`);
  if (field.kind === "unsupported")
    throw new ConditionError(`Column "${column}" is of type "${field.type}", which conditions do not support.`);
  return field;
}

/** Turns a fixed value from the config into the same shape as the field it is compared with. */
function toField(column: string, kind: FieldKind, value: Scalar): Known {
  const fail = (expected: string): never => {
    throw new ConditionError(`Column "${column}" must be compared with ${expected}, not ${JSON.stringify(value)}.`);
  };
  switch (kind) {
    case "text":
      return typeof value === "string" ? { kind, value } : fail("text");
    case "number":
    case "choice":
      return typeof value === "number" ? { kind, value } : fail("a number");
    case "boolean":
      return typeof value === "boolean" ? { kind, value } : fail("true or false");
    case "lookup":
      return typeof value === "string" && GUID.test(value) ? { kind, value } : fail("a GUID");
    case "date":
    case "datetime":
      if (typeof value === "string" && isRealDate(value)) return { kind: "date", value };
      if (kind === "datetime" && typeof value === "string" && DATE_TIME_WITH_ZONE.test(value) && !isNaN(Date.parse(value)))
        return { kind, value: Date.parse(value) };
      return fail(kind === "date" ? "a date (YYYY-MM-DD)" : "a date (YYYY-MM-DD) or a date and time with a time zone");
  }
}

/** Reduces two non-empty fields to values JavaScript can compare directly. */
function comparable(condition: Comparison, a: Known, b: Known): [Scalar, Scalar] {
  const plain = (f: Known): Scalar => {
    if (f.kind === "text") return (f.value as string).toLowerCase();
    if (f.kind === "lookup") return normaliseGuid(f.value as string);
    return f.value as Scalar;
  };
  if (a.kind === b.kind) return [plain(a), plain(b)];
  // A date against a date and time compares calendar days in the user's time zone.
  const day = (f: Known) => (f.kind === "datetime" ? localDate(f.value as number) : f.kind === "date" ? f.value : null);
  const [dayA, dayB] = [day(a), day(b)];
  if (dayA !== null && dayB !== null) return [dayA, dayB];
  throw new ConditionError(
    `Column "${condition.column}" (${a.kind}) cannot be compared with "${condition.otherColumn}" (${b.kind}).`,
  );
}

function compare(condition: Comparison, readField: ReadField): boolean {
  const { column, op } = condition;
  const left = read(column, readField);
  if (!ALLOWED[left.kind].includes(op))
    throw new ConditionError(`Operator "${op}" cannot be used on column "${column}" (${left.kind}).`);

  if (op === "in") {
    if (!Array.isArray(condition.value)) throw new ConditionError(`"in" on column "${column}" needs a list of values.`);
    const options = condition.value.map((v) => toField(column, left.kind, v));
    return !isEmpty(left) && options.some((o) => equal(condition, left, o));
  }

  let right: Known | null;
  if (condition.otherColumn !== undefined) right = read(condition.otherColumn, readField);
  else if (condition.value === null) right = null;
  else if (condition.value === undefined || Array.isArray(condition.value))
    throw new ConditionError(`"${op}" on column "${column}" needs a single value.`);
  else right = toField(column, left.kind, condition.value);

  const leftEmpty = isEmpty(left);
  const rightEmpty = right === null || isEmpty(right);
  // Checked even when a side is empty, so a type mistake shows up straight away.
  if (right && right.kind !== left.kind) comparable(condition, sample(left), sample(right));

  if (op === "eq" || op === "neq") {
    const same = leftEmpty || rightEmpty ? leftEmpty && rightEmpty : equal(condition, left, right as Known);
    return op === "eq" ? same : !same;
  }
  if (leftEmpty || rightEmpty) return false;

  const [a, b] = comparable(condition, left, right as Known);
  switch (op) {
    case "gt":
      return a > b;
    case "gte":
      return a >= b;
    case "lt":
      return a < b;
    case "lte":
      return a <= b;
    case "contains":
      return String(a).includes(String(b));
    case "beginsWith":
      return String(a).startsWith(String(b));
  }
}

function sample(field: Known): Known {
  return field.value !== null ? field : ({ kind: field.kind, value: field.kind === "date" ? "2000-01-01" : 0 } as Known);
}

function equal(condition: Comparison, a: Known, b: Known): boolean {
  const [x, y] = comparable(condition, a, b);
  return x === y;
}

/**
 * Evaluates a condition against current values. Every part is evaluated, without
 * short-circuiting, so a broken part always surfaces as a ConditionError.
 */
export function evaluate(condition: Condition | boolean, readField: ReadField): boolean {
  if (typeof condition === "boolean") return condition;
  if ("all" in condition) return condition.all.map((c) => evaluate(c, readField)).every(Boolean);
  if ("any" in condition) return condition.any.map((c) => evaluate(c, readField)).some(Boolean);
  if ("not" in condition) return !evaluate(condition.not, readField);
  return compare(condition, readField);
}

/** Every single comparison in a condition, however deeply nested. */
export function comparisonsIn(condition: Condition | boolean | undefined): Comparison[] {
  if (condition === undefined || typeof condition === "boolean") return [];
  if ("all" in condition) return condition.all.flatMap(comparisonsIn);
  if ("any" in condition) return condition.any.flatMap(comparisonsIn);
  if ("not" in condition) return comparisonsIn(condition.not);
  return [condition];
}

export function columnsIn(condition: Condition | boolean | undefined): string[] {
  return comparisonsIn(condition).flatMap((c) => (c.otherColumn === undefined ? [c.column] : [c.column, c.otherColumn]));
}
