/**
 * Keeps the panel in view while the form scrolls. It only ever styles the panel's own two
 * elements. If the page around it prevents this, the panel scrolls with the form.
 */
const GAP = 8;
/** Wider than this share of the form means nothing is beside the panel, so pinning it would cover fields. */
const SIDE_BY_SIDE = 0.6;
const MIN_HEIGHT = 200;
/** Notices what raises no event, such as switching form tabs. */
const CHECK_MS = 1000;

/** The boxes around the panel that can scroll, nearest first. */
function scrollers(from: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (let e = from.parentElement; e; e = e.parentElement)
    if (/auto|scroll|overlay/.test(getComputedStyle(e).overflowY) && e.clientHeight >= MIN_HEIGHT) found.push(e);
  return found;
}

/** Ordinary hidden overflow does not cut off an element held in place, but these do. */
function isClipped(from: HTMLElement): boolean {
  for (let e = from.parentElement; e; e = e.parentElement) {
    const css = getComputedStyle(e);
    if (css.clipPath !== "none" || /paint|strict|content/.test(css.contain)) return true;
  }
  return false;
}

/** `slot` keeps the panel's place on the form. `panel` is inside it. Returns a function that stops. */
export function pin(slot: HTMLElement, panel: HTMLElement, onLayout: (sideBySide: boolean) => void): () => void {
  let impossible = false;
  let proven = false;
  let frame = 0;

  const release = () => {
    slot.style.height = "";
    Object.assign(panel.style, { position: "", top: "", left: "", width: "", zIndex: "" });
  };

  const update = () => {
    frame = 0;
    const place = slot.getBoundingClientRect();
    if (place.width === 0) return; // On a form tab that is not showing.
    const around = scrollers(slot);
    const formWidth = around.length ? Math.max(...around.map((s) => s.clientWidth)) : window.innerWidth;
    const sideBySide = place.width < formWidth * SIDE_BY_SIDE;
    onLayout(sideBySide);

    const scroller = around.find((s) => s.scrollHeight > s.clientHeight + 1) ?? around[0];
    const view = scroller?.getBoundingClientRect();
    const top = Math.max(0, view?.top ?? 0) + GAP;
    const height = Math.min(window.innerHeight, view?.bottom ?? 0) - top - GAP;
    if (!sideBySide || !scroller || impossible || isClipped(slot) || height < MIN_HEIGHT) {
      release();
      panel.style.maxHeight = "";
      return;
    }
    panel.style.maxHeight = `${height}px`;
    if (place.top >= top) return release();

    slot.style.height = `${panel.offsetHeight}px`;
    Object.assign(panel.style, { position: "fixed", top: `${top}px`, left: `${place.left}px`, width: `${place.width}px`, zIndex: "1" });
    const at = panel.getBoundingClientRect();
    const moved = Math.abs(at.top - top) > 2 || Math.abs(at.left - place.left) > 2;
    const covered = !proven && !panel.contains(document.elementFromPoint(at.left + at.width / 2, at.top + 4));
    if (moved || covered) {
      impossible = true;
      release();
      panel.style.maxHeight = "";
    } else proven = true;
  };

  const schedule = () => {
    frame ||= requestAnimationFrame(update);
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(slot);
  observer.observe(panel);
  // Scrolling does not bubble, but it can be caught on the way down.
  document.addEventListener("scroll", schedule, { capture: true, passive: true });
  window.addEventListener("resize", schedule);
  const timer = setInterval(schedule, CHECK_MS);
  update();
  return () => {
    cancelAnimationFrame(frame);
    clearInterval(timer);
    observer.disconnect();
    document.removeEventListener("scroll", schedule, { capture: true });
    window.removeEventListener("resize", schedule);
  };
}
