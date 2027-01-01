import type { BPFForm } from "../core/form";
import { normaliseGuid } from "../core/conditions";
import { lostRecordsQuery, type StageCount } from "../core/records";
import type { BPFConfig, FieldKind } from "../core/types";
import type { Table, TableColumn, TableView } from "../core/table";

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
  Targets?: string[];
  Format?: string;
  OptionSet?: { Options: { Value: number; State?: number; Label?: Label }[] } | null;
}

const request = (path: string) =>
  fetch(`/api/data/v9.2/${path}`, { headers: { Accept: "application/json", "OData-Version": "4.0", "OData-MaxVersion": "4.0" } });

/** Text inside a quoted OData value. */
const quoted = (text: string) => encodeURIComponent(text.replace(/'/g, "''"));

async function get(path: string): Promise<Attribute[]> {
  const response = await request(path);
  if (response.status === 404) throw new Error("The table does not exist in this environment.");
  if (!response.ok) throw new Error(`The table could not be read (${response.status}).`);
  return ((await response.json()) as { value: Attribute[] }).value;
}

/** Reads the system views a config names. One that does not exist is left out. */
async function readViews(config: BPFConfig): Promise<Map<string, TableView>> {
  const ids = new Set(config.stages.flatMap((s) => s.fields ?? []).flatMap((f) => (f.view ? [normaliseGuid(f.view)] : [])));
  if (ids.size === 0) return new Map();
  const filter = [...ids].map((id) => `savedqueryid eq ${id}`).join(" or ");
  const response = await request(`savedqueries?$select=savedqueryid,name,returnedtypecode,statecode&$filter=${encodeURIComponent(filter)}`);
  if (!response.ok) throw new Error(`The views could not be read (${response.status}).`);
  const { value } = (await response.json()) as { value: { savedqueryid: string; name: string; returnedtypecode: string; statecode: number }[] };
  return new Map(value.map((v) => [normaliseGuid(v.savedqueryid), { name: v.name, table: v.returnedtypecode, active: v.statecode === 0 }]));
}

/** Reads a config's table, and the views it names, with the signed-in user's own access. Changes nothing. */
export async function readTable(config: BPFConfig): Promise<Table> {
  const entity = config.primaryEntityLogicalName;
  const attributes = `EntityDefinitions(LogicalName='${quoted(entity)}')/Attributes`;
  const typed = (type: string, select: string) => get(`${attributes}/Microsoft.Dynamics.CRM.${type}AttributeMetadata?$select=LogicalName${select}`);
  const options = "&$expand=OptionSet($select=Options)";
  const [all, strings, memos, dates, choices, states, statuses, lookups, views] = await Promise.all([
    get(`${attributes}?$select=LogicalName,AttributeType,AttributeTypeName,DisplayName,AttributeOf`),
    typed("String", ",MaxLength"),
    typed("Memo", ",MaxLength"),
    typed("DateTime", ",Format"),
    typed("Picklist", options),
    typed("State", options),
    typed("Status", options),
    typed("Lookup", ",Targets"),
    readViews(config),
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
  extend(lookups, (c, a) => (c.targets = a.Targets));
  extend(dates, (c, a) => (c.kind = a.Format === "DateOnly" ? "date" : "datetime"));
  extend([...choices, ...states, ...statuses], (c, a) => {
    const list = a.OptionSet?.Options ?? [];
    c.options = list.map((o) => o.Value);
    c.optionLabels = new Map(list.map((o) => [o.Value, o.Label?.UserLocalizedLabel?.Label ?? String(o.Value)]));
  });
  return { columns, views, statusReasons: statuses.flatMap((a) => a.OptionSet?.Options ?? []).map((o) => ({ value: o.Value, state: o.State ?? 0 })) };
}

/**
 * Names of the rows a config refers to by GUID, by normalised GUID. A row that cannot be
 * found or read is left out: the names only make the GUIDs easier to recognise.
 */
export async function readRowNames(entity: string, rows: { column: string; id: string }[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (rows.length === 0) return names;
  const read = async <T>(path: string): Promise<T | null> => {
    const response = await request(path).catch(() => null);
    return response?.ok ? ((await response.json()) as T) : null;
  };
  const definition = (name: string) => `EntityDefinitions(LogicalName='${quoted(name)}')`;
  const lookups = await read<{ value: { LogicalName: string; Targets?: string[] }[] }>(
    `${definition(entity)}/Attributes/Microsoft.Dynamics.CRM.LookupAttributeMetadata?$select=LogicalName,Targets`,
  );
  await Promise.all(
    rows.map(async ({ column, id }) => {
      const guid = normaliseGuid(id);
      for (const target of lookups?.value.find((l) => l.LogicalName === column)?.Targets ?? []) {
        const table = await read<{ EntitySetName: string; PrimaryNameAttribute: string }>(`${definition(target)}?$select=EntitySetName,PrimaryNameAttribute`);
        const row = table?.PrimaryNameAttribute && (await read<Record<string, string>>(`${table.EntitySetName}(${guid})?$select=${table.PrimaryNameAttribute}`));
        if (table && row && row[table.PrimaryNameAttribute]) return void names.set(guid, row[table.PrimaryNameAttribute]);
      }
    }),
  );
  return names;
}

/** Dataverse's code for a query that would aggregate more than 50,000 records. */
const TOO_MANY = "0x8004e023";

/** Counts the records on stages the config does not have, as far as the signed-in user can read them. */
export async function readLostRecords(config: BPFConfig, table: Table): Promise<StageCount[]> {
  const definition = await request(`EntityDefinitions(LogicalName='${quoted(config.primaryEntityLogicalName)}')?$select=EntitySetName`);
  if (!definition.ok) throw new Error(`The table could not be read (${definition.status}).`);
  const { EntitySetName } = (await definition.json()) as { EntitySetName: string };
  const response = await request(`${EntitySetName}?fetchXml=${encodeURIComponent(lostRecordsQuery(config, table.columns.has("statecode")))}`);
  if (!response.ok) {
    const error = ((await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null)?.error;
    if (error?.code?.toLowerCase() === TOO_MANY) throw new Error("More than 50,000 records are on stages that are not in this config.");
    throw new Error(`The records could not be read (${response.status}). ${error?.message ?? ""}`.trim());
  }
  const { value } = (await response.json()) as { value: { stage: string; state?: number; records: number }[] };
  return value.map(({ stage, state, records }) => ({ key: stage, active: (state ?? 0) === 0, count: records }));
}

/** Reads the table's active main forms, as last published. */
export async function readForms(entity: string): Promise<BPFForm[]> {
  const response = await request(`systemforms?$select=name,formxml&$filter=objecttypecode eq '${quoted(entity)}' and type eq 2 and formactivationstate eq 1`);
  if (!response.ok) throw new Error(`The forms could not be read (${response.status}).`);
  const { value } = (await response.json()) as { value: { name: string; formxml: string }[] };
  return value.map(({ name, formxml }) => {
    const xml = new DOMParser().parseFromString(formxml, "text/xml");
    const all = (selector: string) => Array.from(xml.querySelectorAll(selector));
    const handler = all("Handler").find((h) => h.getAttribute("functionName") === "ach.BetterBPF.onLoad");
    const isOn = (attribute: string) => /^(true|1)$/i.test(handler?.getAttribute(attribute) ?? "");
    return {
      name,
      columns: all("control[datafieldname]").map((c) => (c.getAttribute("datafieldname") as string).toLowerCase()),
      handler: handler ? { enabled: isOn("enabled"), passesContext: isOn("passExecutionContext") } : null,
      hasPanel: all("customControl").some((c) => /(^|_)ach\.BPFPanel$/.test(c.getAttribute("name") ?? "")),
    };
  });
}
