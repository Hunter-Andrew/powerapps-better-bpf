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

/** "away" is certain. "unsure" can be a passing mismatch, such as while a new record gets its ID. */
export type Whereabouts = "here" | "unsure" | "away";

/**
 * Whether the app is still showing this form. Power Apps raises no event when the user
 * leaves a form, and a form left behind can keep reporting itself as the current page, or
 * throw when asked. So any one sign of having left is enough.
 */
function whereabouts(form: Xrm.FormContext): Whereabouts {
  try {
    const entity = form.data.entity.getEntityName();
    const id = bare(form.data.entity.getId());
    const page = (Xrm.Utility.getPageContext() as any)?.input;
    const address = appAddress();
    const pageType = address?.get("pagetype");
    const addressEntity = address?.get("etn");

    if (page && (page.pageType !== "entityrecord" || page.entityName !== entity)) return "away";
    if ((pageType && pageType !== "entityrecord") || (addressEntity && addressEntity !== entity)) return "away";

    // Another record of the same table is on its way, and its own form script will take the panel over.
    const addressId = bare(address?.get("id"));
    if (!page || bare(page.entityId) !== id || (id && addressId && addressId !== id)) return "unsure";
    return "here";
  } catch {
    return "away";
  }
}

const CHECK_MS = 100;
/** How long each answer must hold. The app can lag behind a form that is still opening. */
const AWAY_MS = 150;
const UNSURE_MS = 1500;

/** The browser's Navigation API, which announces address changes. Not every browser has it. */
function appNavigation(): EventTarget | undefined {
  try {
    return ((window.top ?? window) as { navigation?: EventTarget }).navigation;
  } catch {
    return undefined;
  }
}

/** Calls onLeave once, soon after the user leaves the form. Returns a function that stops watching. */
export function watchForLeaving(form: Xrm.FormContext, onLeave: () => void): () => void {
  let arrived = false;
  let missingSince: number | null = null;

  const check = () => {
    // Nobody can leave a form in a tab they are not looking at.
    if (document.hidden) return;
    const where = whereabouts(form);
    if (where === "here") {
      arrived = true;
      missingSince = null;
      return;
    }
    missingSince ??= Date.now();
    if (Date.now() - missingSince < (where === "away" && arrived ? AWAY_MS : UNSURE_MS)) return;
    stop();
    onLeave();
  };
  // Only starts the clock sooner. The timer does the job wherever this event is missing.
  const navigation = appNavigation();
  navigation?.addEventListener("currententrychange", check);
  const timer = setInterval(check, CHECK_MS);
  const stop = () => {
    clearInterval(timer);
    navigation?.removeEventListener("currententrychange", check);
  };
  return stop;
}
