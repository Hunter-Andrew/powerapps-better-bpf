/* eslint-disable @typescript-eslint/no-explicit-any */
const bare = (id: string | null | undefined) => (id ?? "").replace(/[{}]/g, "").toLowerCase();

/** The app's address. Null if this frame may not read it. */
function appAddress(): URLSearchParams | null {
  try {
    return new URLSearchParams((window.top ?? window).location.search);
  } catch {
    return null;
  }
}

/**
 * Whether the app is still showing this form. Power Apps raises no event when the user
 * leaves a form, and a form left behind can keep reporting itself as the current page, or
 * throw when asked. So any one sign of having left is enough.
 */
export function isShowing(form: Xrm.FormContext): boolean {
  try {
    const entity = form.data.entity.getEntityName();
    const id = bare(form.data.entity.getId());

    const page = (Xrm.Utility.getPageContext() as any)?.input ?? {};
    if (page.pageType !== "entityrecord" || page.entityName !== entity || bare(page.entityId) !== id) return false;

    const address = appAddress();
    const pageType = address?.get("pagetype");
    if (pageType && pageType !== "entityrecord") return false;
    const addressEntity = address?.get("etn");
    if (addressEntity && addressEntity !== entity) return false;
    // A record saved for the first time may not have its ID in the address yet, so only a different ID counts.
    const addressId = bare(address?.get("id"));
    return !(id && addressId && addressId !== id);
  } catch {
    return false;
  }
}
