interface StatusOption {
  Value: number;
  State: number;
}

/**
 * Finds the state a status reason belongs to. Throws if the table has no such status
 * reason, or if it belongs to the active state (0).
 */
export async function inactiveStateFor(entity: string, statusReason: number): Promise<number> {
  const url =
    `${Xrm.Utility.getGlobalContext().getClientUrl()}/api/data/v9.2/EntityDefinitions(LogicalName='${encodeURIComponent(entity)}')` +
    `/Attributes/Microsoft.Dynamics.CRM.StatusAttributeMetadata?$select=LogicalName&$expand=OptionSet($select=Options)`;
  const response = await fetch(url, { headers: { Accept: "application/json", "OData-Version": "4.0", "OData-MaxVersion": "4.0" } });
  if (!response.ok) throw new Error(`Finish cannot be used: the status reasons of "${entity}" could not be read (${response.status}).`);
  const body = (await response.json()) as { value: { OptionSet: { Options: StatusOption[] } }[] };
  const option = body.value[0]?.OptionSet.Options.find((o) => o.Value === statusReason);
  if (!option) throw new Error(`Finish cannot be used: status reason ${statusReason} does not exist on "${entity}".`);
  if (option.State === 0) throw new Error(`Finish cannot be used: status reason ${statusReason} on "${entity}" is not an inactive status.`);
  return option.State;
}
