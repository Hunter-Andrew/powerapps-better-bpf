/**
 * How a PCF finds the script of the form it is on. Both can reach the app's window, so
 * the form script lists its form there. Each browser tab has its own window, which keeps
 * tabs apart. Records are matched by ID, because a record can be open in a dialog over another.
 */
interface FormEntry {
  session: string;
  entity: string;
  /** Empty until a new record is first saved. Throws if the form is gone. */
  recordId(): string;
}

/** What a PCF knows about where it is. Undefined where the platform does not say. */
export interface Place {
  entity?: string;
  recordId?: string;
}

const KEY = "ach_betterbpf_forms";

/** The outermost window this code may use. The app itself can be inside another site, such as Teams. */
function appWindow(): Window & { [KEY]?: FormEntry[] } {
  let found: Window = window;
  while (found.parent !== found) {
    try {
      void found.parent.document.body;
    } catch {
      break;
    }
    found = found.parent;
  }
  return found;
}

export const bareId = (id: string | null | undefined): string => (id ?? "").replace(/[{}]/g, "").toLowerCase();

export function registerForm(entry: FormEntry): () => void {
  const app = appWindow();
  app[KEY] = [entry, ...(app[KEY] ?? [])];
  return () => (app[KEY] = app[KEY]?.filter((e) => e !== entry));
}

/** Every form with a running script, newest first. */
export function openForms(): { session: string; entity: string; recordId: string }[] {
  return (appWindow()[KEY] ?? []).flatMap((e) => {
    try {
      return [{ session: e.session, entity: e.entity, recordId: bareId(e.recordId()) }];
    } catch {
      return [];
    }
  });
}

export function findSession(place: Place): string | null {
  const forms = openForms();
  // Without any details, the newest form is the one being loaded.
  const match = place.entity === undefined ? forms[0] : forms.find((f) => f.entity === place.entity && f.recordId === bareId(place.recordId));
  return match?.session ?? null;
}
