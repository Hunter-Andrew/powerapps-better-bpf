/**
 * Highlights a field on the form for a few seconds. Power Apps has no supported way to do this, so it
 * looks for the field in the page. It plays an animation over it, which changes none of the page's own
 * styles and ends by itself. If the field cannot be found, only the highlight is missing: the form
 * script has already moved the focus there in the supported way.
 */
const SHOW_MS = 5000;
const LOOK_MS = 100;
/** A form tab that was not open yet needs time to draw its fields. */
const GIVE_UP_MS = 4000;
/** How long to look for the field's own element before settling for whatever has the focus. */
const FOCUS_AFTER_MS = 800;

let animation: Animation | null = null;
let timer: ReturnType<typeof setInterval> | undefined;

const usable = (e: Element | null): e is HTMLElement => e instanceof HTMLElement && e.getClientRects().length > 0 && !e.closest(".ach-bpf");

/** Power Apps marks a field's element with its control's name. Microsoft does not document these attributes. */
function fieldElement(control: string): HTMLElement | null {
  const name = CSS.escape(control);
  for (const selector of [`[data-id="${name}-FieldSectionItemContainer"]`, `[data-control-name="${name}"]`, `[data-id="${name}"]`]) {
    const found = Array.from(document.querySelectorAll(selector)).find(usable);
    if (found) return found as HTMLElement;
  }
  return null;
}

/** Not tied to the panel that asks, because opening another form tab can remove it. */
export function spotlight(control: string): void {
  clearInterval(timer);
  animation?.cancel();
  const started = Date.now();
  const focusedBefore = document.activeElement;
  timer = setInterval(() => {
    const waited = Date.now() - started;
    const focused = document.activeElement;
    const byFocus = waited > FOCUS_AFTER_MS && focused !== focusedBefore && focused !== document.body && usable(focused) ? focused : null;
    const element = fieldElement(control) ?? byFocus;
    if (!element && waited < GIVE_UP_MS) return;
    clearInterval(timer);
    if (!element) return;
    element.scrollIntoView({ block: "center" });
    const on = { outline: "3px solid #0f5c9c", outlineOffset: "-3px", backgroundColor: "#d6e8f7" };
    animation = element.animate([on, { ...on, offset: 0.85 }, { outline: "3px solid transparent", outlineOffset: "-3px" }], SHOW_MS);
  }, LOOK_MS);
}
