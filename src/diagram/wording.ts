import { normaliseGuid } from "../core/conditions";
import type { Table } from "../core/table";
import type { Comparison, FieldKind, Operator, Scalar } from "../core/types";

export interface Names {
  table: Table | null;
  /** By normalised GUID. */
  rows: Map<string, string>;
  kinds: Map<string, FieldKind | null>;
  /** Show logical names and raw values, close to the JSON. */
  raw: boolean;
}

const RAW: Record<Operator, string> = {
  eq: "=",
  neq: "≠",
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
  in: "in",
  contains: "contains",
  beginsWith: "beginsWith",
};
const PLAIN: Record<Operator, string> = {
  eq: "is",
  neq: "is not",
  gt: "is more than",
  gte: "is at least",
  lt: "is less than",
  lte: "is at most",
  in: "is one of",
  contains: "contains",
  beginsWith: "begins with",
};
const DATES: Partial<Record<Operator, string>> = { gt: "is after", gte: "is on or after", lt: "is before", lte: "is on or before" };

export function columnName(names: Names, column: string): string {
  return names.raw ? column : (names.table?.columns.get(column)?.label ?? column);
}

export function rowName(names: Names, id: string): string {
  return (!names.raw && names.rows.get(normaliseGuid(id))) || id;
}

/** The name of a view set on a lookup. */
export function viewName(names: Names, id: string): string {
  return (!names.raw && names.table?.views.get(normaliseGuid(id))?.name) || id;
}

function valueText(names: Names, column: string, value: Scalar): string {
  if (names.raw) return JSON.stringify(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return names.table?.columns.get(column)?.optionLabels?.get(value) ?? value.toLocaleString();
  const kind = names.kinds.get(column);
  if (kind === "lookup") return rowName(names, value);
  if (kind === "date" || kind === "datetime") {
    const day = value.length === 10;
    const date = new Date(day ? `${value}T00:00` : value);
    if (!isNaN(date.getTime())) return day ? date.toLocaleDateString(undefined, { dateStyle: "medium" }) : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  }
  return `“${value}”`;
}

/** One comparison as text. */
export function comparisonText(names: Names, { column, op, value, otherColumn }: Comparison): string {
  const left = columnName(names, column);
  if (!names.raw && value === null) return `${left} ${op === "eq" ? "is empty" : "has a value"}`;
  const kind = names.kinds.get(column);
  const verb = names.raw ? RAW[op] : (((kind === "date" || kind === "datetime") && DATES[op]) || PLAIN[op]);
  if (otherColumn !== undefined) return `${left} ${verb} ${columnName(names, otherColumn)}`;
  if (Array.isArray(value)) {
    const list = value.map((v) => valueText(names, column, v)).join(", ");
    return `${left} ${verb} ${names.raw ? `[${list}]` : list}`;
  }
  return `${left} ${verb} ${value === null || value === undefined ? "null" : valueText(names, column, value)}`;
}

/** The text of a "comment", which may hold anything. */
export function commentOf(entry: object | undefined): string | null {
  const comment = (entry as { comment?: unknown } | undefined)?.comment;
  if (comment === undefined || comment === null || comment === "") return null;
  if (typeof comment === "string") return comment;
  if (Array.isArray(comment) && comment.every((c) => typeof c === "string")) return comment.join("\n");
  return JSON.stringify(comment);
}
