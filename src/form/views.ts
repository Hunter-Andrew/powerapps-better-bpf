import { normaliseGuid } from "../core/conditions";

const tables = new Map<string, string>();

/** The table a system view lists. Throws an Error naming the view if it cannot be used. */
export async function viewTable(view: string): Promise<string> {
  const id = normaliseGuid(view);
  const known = tables.get(id);
  if (known) return known;
  let found;
  try {
    found = await Xrm.WebApi.retrieveRecord("savedquery", id, "?$select=returnedtypecode,statecode");
  } catch (e) {
    throw new Error(`The view "${view}" set for this field could not be read. Contact an administrator. ${(e as Error).message ?? ""}`.trim());
  }
  if (found.statecode !== 0) throw new Error(`The view "${view}" set for this field is turned off. Contact an administrator.`);
  tables.set(id, found.returnedtypecode);
  return found.returnedtypecode;
}
