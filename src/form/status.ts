export interface StatusReason {
  value: number;
  text: string;
  /** 0 is active. */
  state: number;
}

export interface StatusReasons {
  all: StatusReason[];
  /** The one Dataverse uses for active records when none is given. */
  defaultActive: number | undefined;
}

interface Option {
  Value: number;
  State?: number;
  DefaultStatus?: number;
  Label?: { UserLocalizedLabel?: { Label?: string } | null };
}

const cache = new Map<string, Promise<StatusReasons>>();

async function readOptions(entity: string, type: "Status" | "State"): Promise<Option[]> {
  const url =
    `${Xrm.Utility.getGlobalContext().getClientUrl()}/api/data/v9.2/EntityDefinitions(LogicalName='${encodeURIComponent(entity)}')` +
    `/Attributes/Microsoft.Dynamics.CRM.${type}AttributeMetadata?$select=LogicalName&$expand=OptionSet($select=Options)`;
  const response = await fetch(url, { headers: { Accept: "application/json", "OData-Version": "4.0", "OData-MaxVersion": "4.0" } });
  if (!response.ok) throw new Error(`The status reasons of "${entity}" could not be read (${response.status}).`);
  const body = (await response.json()) as { value: { OptionSet: { Options: Option[] } }[] };
  return body.value[0]?.OptionSet.Options ?? [];
}

/** A table's status reasons. Read once per app load. */
export function readStatusReasons(entity: string): Promise<StatusReasons> {
  let reading = cache.get(entity);
  if (!reading) {
    reading = Promise.all([readOptions(entity, "Status"), readOptions(entity, "State")]).then(([reasons, states]) => ({
      all: reasons.map((o) => ({ value: o.Value, state: o.State ?? 0, text: o.Label?.UserLocalizedLabel?.Label ?? String(o.Value) })),
      defaultActive: states.find((s) => s.Value === 0)?.DefaultStatus,
    }));
    reading.catch(() => cache.delete(entity));
    cache.set(entity, reading);
  }
  return reading;
}

/**
 * Finds the state a status reason belongs to. Throws if the table has no such status
 * reason, or if it belongs to the active state.
 */
export async function inactiveStateFor(entity: string, statusReason: number): Promise<number> {
  const option = (await readStatusReasons(entity)).all.find((o) => o.value === statusReason);
  if (!option) throw new Error(`Finish cannot be used: status reason ${statusReason} does not exist on "${entity}".`);
  if (option.state === 0) throw new Error(`Finish cannot be used: status reason ${statusReason} on "${entity}" is not an inactive status.`);
  return option.state;
}
