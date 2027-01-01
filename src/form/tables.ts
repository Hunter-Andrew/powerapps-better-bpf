/** Undefined while being read, null if it could not be. */
const names = new Map<string, string | null | undefined>();

async function readName(entity: string): Promise<string | null> {
  const url = `${Xrm.Utility.getGlobalContext().getClientUrl()}/api/data/v9.2/EntityDefinitions(LogicalName='${encodeURIComponent(entity)}')?$select=DisplayName`;
  const response = await fetch(url, { headers: { Accept: "application/json", "OData-Version": "4.0", "OData-MaxVersion": "4.0" } });
  if (!response.ok) return null;
  const body = (await response.json()) as { DisplayName?: { UserLocalizedLabel?: { Label?: string } | null } };
  return body.DisplayName?.UserLocalizedLabel?.Label ?? null;
}

/** A table's display name in the user's language, such as "Team". Read once per app load; undefined until then. */
export function tableName(entity: string): string | undefined {
  if (!names.has(entity)) {
    names.set(entity, undefined);
    readName(entity)
      .then((name) => names.set(entity, name))
      .catch(() => names.set(entity, null)); // Only a hint for the user, so it is not worth an error.
  }
  return names.get(entity) ?? undefined;
}
