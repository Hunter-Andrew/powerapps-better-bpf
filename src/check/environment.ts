import type { FieldKind } from "../core/types";
import type { Table, TableColumn } from "../core/table";

const KINDS: Record<string, FieldKind> = {
  String: "text",
  Memo: "text",
  Integer: "number",
  Decimal: "number",
  Double: "number",
  Money: "number",
  Picklist: "choice",
  State: "choice",
  Status: "choice",
  Boolean: "boolean",
  Lookup: "lookup",
  Owner: "lookup",
  Customer: "lookup",
};

interface Label {
  UserLocalizedLabel?: { Label?: string } | null;
}
interface Attribute {
  LogicalName: string;
  AttributeType: string;
  AttributeTypeName?: { Value: string } | null;
  DisplayName?: Label;
  AttributeOf?: string | null;
  MaxLength?: number;
  Format?: string;
  OptionSet?: { Options: { Value: number; State?: number }[] } | null;
}

async function get(path: string): Promise<Attribute[]> {
  const response = await fetch(`/api/data/v9.2/${path}`, { headers: { Accept: "application/json", "OData-Version": "4.0", "OData-MaxVersion": "4.0" } });
  if (response.status === 404) throw new Error("The table does not exist in this environment.");
  if (!response.ok) throw new Error(`The table could not be read (${response.status}).`);
  return ((await response.json()) as { value: Attribute[] }).value;
}

/** Reads a table's columns with the signed-in user's own access. Changes nothing. */
export async function readTable(entity: string): Promise<Table> {
  const attributes = `EntityDefinitions(LogicalName='${encodeURIComponent(entity.replace(/'/g, "''"))}')/Attributes`;
  const typed = (type: string, select: string) => get(`${attributes}/Microsoft.Dynamics.CRM.${type}AttributeMetadata?$select=LogicalName${select}`);
  const options = "&$expand=OptionSet($select=Options)";
  const [all, strings, memos, dates, choices, states, statuses] = await Promise.all([
    get(`${attributes}?$select=LogicalName,AttributeType,AttributeTypeName,DisplayName,AttributeOf`),
    typed("String", ",MaxLength"),
    typed("Memo", ",MaxLength"),
    typed("DateTime", ",Format"),
    typed("Picklist", options),
    typed("State", options),
    typed("Status", options),
  ]);
  const columns = new Map<string, TableColumn>();
  for (const a of all) {
    if (a.AttributeOf) continue; // Parts of other columns, such as a lookup's name.
    const type = a.AttributeType === "Virtual" ? (a.AttributeTypeName?.Value ?? "Virtual").replace(/Type$/, "") : a.AttributeType;
    columns.set(a.LogicalName, { label: a.DisplayName?.UserLocalizedLabel?.Label ?? a.LogicalName, type, kind: KINDS[type] ?? null });
  }
  const extend = (list: Attribute[], change: (column: TableColumn, a: Attribute) => void) =>
    list.forEach((a) => {
      const column = columns.get(a.LogicalName);
      if (column) change(column, a);
    });
  extend([...strings, ...memos], (c, a) => (c.maxLength = a.MaxLength));
  extend(dates, (c, a) => (c.kind = a.Format === "DateOnly" ? "date" : "datetime"));
  extend([...choices, ...states, ...statuses], (c, a) => (c.options = a.OptionSet?.Options.map((o) => o.Value)));
  return { columns, statusReasons: statuses.flatMap((a) => a.OptionSet?.Options ?? []).map((o) => ({ value: o.Value, state: o.State ?? 0 })) };
}
