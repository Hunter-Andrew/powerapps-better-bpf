/**
 * Keeps the panel in view while the form scrolls. It only ever styles the panel's own two
 * elements, `slot` (its place on the form) and `panel` (inside it), so how well this works
 * depends on the page around them. It tries the smoothest way first:
 * - held: fixed to the window. The page can prevent this.
 * - sticky: the slot becomes as tall as the form beside it, and the browser slides the panel down it.
 * - following: the same tall slot, but moved by script, so it trails the scrolling slightly.
 */
type Way = "held" | "sticky" | "following";

const GAP = 8;
/** Wider than this share of the form means nothing is beside the panel, so it would cover fields. */
const SIDE_BY_SIDE = 0.6;
const MIN_HEIGHT = 200;
/** The most a header drawn over the form can push the panel down. */
const MAX_COVER = 240;
/** Notices what raises no event, such as switching form tabs or the form growing. */
const CHECK_MS = 1000;
const TOLERANCE = 2;

function find(from: HTMLElement, test: (e: HTMLElement) => boolean): HTMLElement | null {
  let e = from.parentElement;
  while (e && !test(e)) e = e.parentElement;
  return e;
}

/** Ordinary hidden overflow does not cut off an element held in place, but these do. */
const clips = (e: HTMLElement) => {
  const css = getComputedStyle(e);
  return css.clipPath !== "none" || /paint|strict|content/.test(css.contain);
};

const scrolls = (e: HTMLElement) =>
  e.scrollHeight > e.clientHeight + 1 && e.clientHeight >= MIN_HEIGHT && /auto|scroll|overlay/.test(getComputedStyle(e).overflowY);

/** `onStatus` gets a short description of what is happening, for the connection details. Returns a function that stops. */
export function pin(slot: HTMLElement, panel: HTMLElement, onStatus: (status: string) => void): () => void {
  let way: Way = "held";
  let proven = false;
  let covered: number | null = null;
  let known: HTMLElement | null = null;
  let frame = 0;
  let scrolledAt = 0;
  let measuredAt = 0;

  const place = (css: Partial<CSSStyleDeclaration>) =>
    Object.assign(panel.style, { position: "", top: "", left: "", width: "", zIndex: "", transform: "", transition: "", ...css });
  const release = () => {
    slot.style.height = "";
    place({});
  };

  /** How far a header drawn over the form covers the top of the panel. */
  const cover = (): number => {
    const { left, width, top, height } = panel.getBoundingClientRect();
    for (let y = 0; y < Math.min(height, MAX_COVER); y += 8) if (panel.contains(document.elementFromPoint(left + width / 2, top + y + 1))) return y;
    return 0;
  };

  /** Makes the slot reach the bottom of the form beside it, without making the form any taller. */
  const stretch = (row: HTMLElement, scroller: HTMLElement) => {
    if (slot.style.height && (Date.now() - measuredAt < CHECK_MS || Date.now() - scrolledAt < CHECK_MS / 2)) return;
    measuredAt = Date.now();
    const { scrollTop } = scroller;
    slot.style.height = "";
    const natural = row.getBoundingClientRect();
    const full = natural.bottom - slot.getBoundingClientRect().top;
    if (full > panel.offsetHeight) {
      slot.style.height = `${full}px`;
      const grown = row.getBoundingClientRect().height - natural.height;
      if (grown > 0) slot.style.height = `${full - grown}px`;
    }
    if (scroller.scrollTop !== scrollTop) scroller.scrollTop = scrollTop;
  };

  /** Returns what to report. */
  const update = (): string | null => {
    const own = slot.getBoundingClientRect();
    if (own.width === 0) return null; // On a form tab that is not showing.
    const row = find(slot, (e) => e.clientWidth > own.width * 1.3);
    // Remembered, because limiting the panel's height can be what stops the form scrolling. Forgetting
    // it then would remove the limit, and the panel would flicker between the two.
    if (known && !(row && known.contains(row))) known = null;
    const scroller = row && (scrolls(row) ? row : find(row, scrolls) ?? known);
    known = scroller;
    const view = scroller?.getBoundingClientRect();
    const top = Math.max(0, view?.top ?? 0) + GAP + (covered ?? 0);
    const height = Math.min(window.innerHeight, view?.bottom ?? 0) - top - GAP;
    if (!row || !scroller || height < MIN_HEIGHT || own.width > scroller.clientWidth * SIDE_BY_SIDE) {
      release();
      panel.style.maxHeight = "";
      return !row ? "no, nothing beside it" : !scroller ? "no, the form does not scroll" : "no, not enough room";
    }
    panel.style.maxHeight = `${height}px`;

    if (way === "held" && find(slot, clips)) way = "sticky";
    if (way === "held") {
      if (own.top >= top) {
        release();
        return proven ? way : "not needed yet";
      }
      slot.style.height = `${panel.offsetHeight}px`;
      place({ position: "fixed", top: `${top}px`, left: `${own.left}px`, width: `${own.width}px`, zIndex: "1" });
      const at = panel.getBoundingClientRect();
      if (Math.abs(at.top - top) <= TOLERANCE && Math.abs(at.left - own.left) <= TOLERANCE) {
        proven = true;
        covered ??= cover();
        return way;
      }
      way = "sticky";
      release();
    }

    stretch(row, scroller);
    const slotNow = slot.getBoundingClientRect();
    const by = Math.max(0, Math.min(top - slotNow.top, slotNow.height - panel.offsetHeight));
    if (way === "sticky") {
      place({ position: "sticky", top: `${GAP + (covered ?? 0)}px`, zIndex: "1" });
      if (by > TOLERANCE && Math.abs(panel.getBoundingClientRect().top - slotNow.top - by) > TOLERANCE) way = "following";
    }
    if (way === "following") place({ transform: by ? `translateY(${by}px)` : "", transition: "transform .12s ease-out", zIndex: "1" });
    if (by > TOLERANCE && way === "sticky") covered ??= cover();
    // While it is still catching up, what is drawn there is not yet the panel.
    else if (by > TOLERANCE && Date.now() - scrolledAt > CHECK_MS / 2) covered ??= cover();
    return `${way}, ${Math.round(slotNow.height)} px to move in`;
  };

  const schedule = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      const status = update();
      if (status) onStatus(status);
    });
  };
  const onScroll = () => {
    scrolledAt = Date.now();
    schedule();
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(slot);
  observer.observe(panel);
  // Scrolling does not bubble, but it can be caught on the way down.
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  window.addEventListener("resize", schedule);
  const timer = setInterval(schedule, CHECK_MS);
  schedule();
  return () => {
    cancelAnimationFrame(frame);
    clearInterval(timer);
    observer.disconnect();
    document.removeEventListener("scroll", onScroll, { capture: true });
    window.removeEventListener("resize", schedule);
  };
}
