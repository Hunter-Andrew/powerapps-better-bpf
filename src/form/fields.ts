import type { FieldInputType, WireValue } from "../bridge/protocol";
import { normaliseGuid } from "../core/conditions";
import type { FieldValue } from "../core/types";
import { viewTable } from "./views";

// The form API is loosely typed across column types, so this file is the only place that deals with it.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Attribute = any;

const TAB_OPENS_MS = 600;

const pad = (n: number, width = 2) => String(n).padStart(width, "0");
const toDate = (d: Date) => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDateTime = (d: Date) => `${toDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function getAttribute(form: Xrm.FormContext, column: string): Attribute | null {
  return form.getAttribute(column) ?? null;
}

export function inputType(attribute: Attribute): FieldInputType | null {
  switch (attribute.getAttributeType()) {
    case "string":
      return "text";
    case "memo":
      return "memo";
    case "integer":
    case "decimal":
    case "double":
    case "money":
      return "number";
    case "optionset":
      return "choice";
    case "boolean":
      return "boolean";
    case "datetime":
      return attribute.getFormat() === "date" ? "date" : "datetime";
    case "lookup":
      return "lookup";
    default:
      return null;
  }
}

/** The value as conditions see it. Undefined when the column is not on the form. */
export function readFieldValue(form: Xrm.FormContext, column: string): FieldValue | undefined {
  const attribute = getAttribute(form, column);
  if (!attribute) return undefined;
  const value = attribute.getValue() ?? null;
  const type = inputType(attribute);
  switch (type) {
    case null:
      return { kind: "unsupported", type: String(attribute.getAttributeType()) };
    case "text":
    case "memo":
      return { kind: "text", value };
    case "date":
      return { kind: "date", value: value && toDate(value) };
    case "datetime":
      return { kind: "datetime", value: value && (value as Date).getTime() };
    case "lookup":
      return { kind: "lookup", value: value?.[0]?.id ?? null };
    default:
      return { kind: type, value };
  }
}

/** The value as the panel's input shows it. */
export function readWireValue(attribute: Attribute): WireValue {
  const value = attribute.getValue() ?? null;
  if (value === null) return null;
  switch (inputType(attribute)) {
    case "date":
      return toDate(value);
    case "datetime":
      return toDateTime(value);
    case "lookup":
      return value[0] ? value[0].name || value[0].id : null;
    default:
      return value;
  }
}

export function label(attribute: Attribute, column: string): string {
  return attribute.controls.get()[0]?.getLabel?.() || column;
}

interface Spot {
  control: any;
  tab: any;
}

/** Where the user can see a column on the form: its control, section and form tab must all be visible. The open tab comes first. */
function spot(attribute: Attribute): Spot | undefined {
  const spots: Spot[] = (attribute.controls.get() as any[]).flatMap((control) => {
    const section = control.getParent?.();
    const tab = section?.getParent?.();
    // Fields in the form's header are in no section.
    return tab && [control, section, tab].every((e) => e.getVisible?.() === true) ? [{ control, tab }] : [];
  });
  return spots.find(({ tab }) => isOpen(tab)) ?? spots[0];
}

const isOpen = (tab: any) => tab.getDisplayState?.() === "expanded";

export function formControl(attribute: Attribute): string | undefined {
  return spot(attribute)?.control.getName();
}

/** Moves to a column's field on the form, opening its form tab first if needed. */
export function locate(form: Xrm.FormContext, column: string): void {
  const attribute = getAttribute(form, column);
  const found = attribute && spot(attribute);
  if (!found) return;
  const { control, tab } = found;
  const opening = !isOpen(tab);
  if (opening) tab.setFocus();
  control.setFocus?.();
  // The field may not have been drawn yet.
  if (opening) setTimeout(() => control.setFocus?.(), TAB_OPENS_MS);
}

export function options(attribute: Attribute): { value: number; text: string }[] | undefined {
  const type = inputType(attribute);
  if (type !== "choice" && type !== "boolean") return undefined;
  const list: { value: number; text: string }[] = attribute.getOptions?.() ?? [];
  // The form adds an empty entry to choices. The panel draws its own.
  return list.filter((o) => o.text && Number(o.value) >= 0).map((o) => ({ value: Number(o.value), text: o.text }));
}

export function isLocked(form: Xrm.FormContext, attribute: Attribute): boolean {
  const privilege = attribute.getUserPrivilege?.();
  const isNew = form.ui.getFormType() === 1;
  if (privilege && (isNew ? !privilege.canCreate : !privilege.canUpdate)) return true;
  const controls = attribute.controls.get() as any[];
  return controls.length > 0 && controls.every((c) => c.getDisabled?.() === true);
}

/** Converts a value from the panel and checks the column's limits. Throws an Error with a message for the user. */
function fromWire(attribute: Attribute, value: WireValue): unknown {
  if (value === null || value === "") return null;
  const type = inputType(attribute);
  switch (type) {
    case "text":
    case "memo": {
      const max = attribute.getMaxLength?.();
      if (max && String(value).length > max) throw new Error(`Use ${max} characters or fewer.`);
      return String(value);
    }
    case "number": {
      const n = Number(value);
      if (!Number.isFinite(n)) throw new Error("Enter a number.");
      const [min, max, precision] = [attribute.getMin?.(), attribute.getMax?.(), attribute.getPrecision?.()];
      if (attribute.getAttributeType() === "integer" && !Number.isInteger(n)) throw new Error("Enter a whole number.");
      if (typeof min === "number" && n < min) throw new Error(`Enter ${min} or more.`);
      if (typeof max === "number" && n > max) throw new Error(`Enter ${max} or less.`);
      return typeof precision === "number" ? Number(n.toFixed(precision)) : n;
    }
    case "choice":
      if (!options(attribute)?.some((o) => o.value === value)) throw new Error("Choose one of the options.");
      return value;
    case "boolean":
      return value === true;
    case "date":
    case "datetime": {
      // Without a zone, a date and time is read as local; the time is added so dates are too.
      const date = new Date(type === "date" ? `${value}T00:00` : String(value));
      if (isNaN(date.getTime())) throw new Error("Enter a valid date.");
      return date;
    }
    default:
      throw new Error("This field cannot be edited here.");
  }
}

/** Sets a value the way a user would: through the form, running its on-change handlers. */
export function writeWireValue(form: Xrm.FormContext, column: string, value: WireValue): void {
  const attribute = getAttribute(form, column);
  if (!attribute) throw new Error(`Column "${column}" is not on the form.`);
  if (isLocked(form, attribute)) throw new Error("You cannot edit this field.");
  attribute.setValue(fromWire(attribute, value));
  attribute.fireOnChange();
}

/** Dataverse gives every user-owned table this column. It cannot be renamed, holds a user or a team, and is never empty. */
const OWNER = "ownerid";
const OWNER_TABLES = ["systemuser", "team"];

/** The tables a lookup can point to. A polymorphic one, such as Owner or Customer, has several. */
function lookupTables(attribute: Attribute): string[] {
  const control = (attribute.controls.get() as any[]).find((c) => typeof c.getEntityTypes === "function");
  const tables: string[] = control?.getEntityTypes() ?? [];
  return tables.length === 0 && attribute.getName() === OWNER ? OWNER_TABLES : tables;
}

/** The table of the chosen row, if the lookup could also point to another table. */
export function polymorphicTable(attribute: Attribute): string | undefined {
  if (inputType(attribute) !== "lookup" || lookupTables(attribute).length < 2) return undefined;
  return attribute.getValue()?.[0]?.entityType;
}

export function canClear(attribute: Attribute): boolean {
  return attribute.getName() !== OWNER;
}

/**
 * Opens the standard record picker, because the panel has no supported lookup control of its own.
 * It starts with the user's recent records, unless all are asked for. With a view it offers only that
 * view's records, so never the recent ones, and only the view's table if the lookup has several.
 */
export async function pickLookup(form: Xrm.FormContext, column: string, all: boolean, view?: string): Promise<void> {
  const attribute = getAttribute(form, column);
  if (!attribute || inputType(attribute) !== "lookup") throw new Error(`Column "${column}" is not a lookup on this form.`);
  if (isLocked(form, attribute)) throw new Error("You cannot edit this field.");
  let entityTypes = lookupTables(attribute);
  if (view) {
    const table = await viewTable(view);
    if (entityTypes.length > 0 && !entityTypes.includes(table)) throw new Error(`The view "${view}" set for this field lists "${table}", which this lookup cannot hold. Contact an administrator.`);
    entityTypes = [table];
  }
  if (entityTypes.length === 0) throw new Error("The form does not say which table this lookup uses.");
  const current = attribute.getValue()?.[0]?.entityType;
  const picked = await Xrm.Utility.lookupObjects({
    entityTypes,
    defaultEntityType: entityTypes.includes(current) ? current : entityTypes[0],
    allowMultiSelect: false,
    // Without recent records the picker is said to stay empty until the user searches. A line break makes it
    // search at once, without showing in the search box. That is a known trick, not documented behaviour.
    ...((all || view) && { disableMru: true, searchText: "\n" }),
    ...(view && { defaultViewId: normaliseGuid(view), viewIds: [normaliseGuid(view)] }),
  } as Xrm.LookupOptions);
  if (!picked?.length) return;
  attribute.setValue([{ id: picked[0].id, name: picked[0].name, entityType: picked[0].entityType }]);
  attribute.fireOnChange();
}
