/**
 * Makes the side pane narrower than Power Apps allows. UNSUPPORTED by Microsoft: it overrides
 * the app's own page styling, so an update may stop it working. It is built to fail back to
 * the normal width when that happens:
 * - It finds the pane by looking for our panel, not by the app's class names or IDs.
 * - It only adds marker attributes and one stylesheet, so removing those undoes everything.
 * - It measures the result, and gives up until the page is refreshed if that is not as intended.
 * - Its rules stop matching by themselves once our panel is no longer on the page.
 */
const MARK = "data-ach-bpf-narrow";
const STYLE_ID = "ach_bpfpanel_narrow";
const CHECK_MS = 200;
/** By now the rest of the app has filled the space, or it is not going to. */
const SETTLED_MS = 600;
/** How long to look for the panel, and to keep trying while the pane is still opening. */
const GIVE_UP_MS = 15_000;
const MAX_ATTEMPTS = 10;
/** A box this much wider than the panel is the page itself. The bar of pane buttons is well under this. */
const MAX_EXTRA = 120;
const TOLERANCE = 3;
const NOT_SHOWN = 40;

/** Set when the override did not work, until the page is refreshed. */
let broken = false;

const appDocument = (): Document => (window.top ?? window).document;
const widthOf = (element: Element) => element.getBoundingClientRect().width;

function clearNarrow(): void {
  try {
    const doc = appDocument();
    doc.getElementById(STYLE_ID)?.remove();
    doc.querySelectorAll(`[${MARK}]`).forEach((e) => e.removeAttribute(MARK));
  } catch {
    // The app's page cannot be reached, so nothing was added to it.
  }
}

interface Found {
  /** The element in the app's own page that holds the panel, however many frames deep the panel is. */
  holder: HTMLElement;
  panel: HTMLElement;
}

function findPanel(doc: Document, session: string): Found | null {
  const panel = doc.querySelector<HTMLElement>(`[data-ach-bpf-session="${session}"]`);
  if (panel) return { holder: panel, panel };
  for (const frame of doc.querySelectorAll("iframe")) {
    try {
      const inside = frame.contentDocument && findPanel(frame.contentDocument, session);
      if (inside) return { holder: frame, panel: inside.panel };
    } catch {
      // Another site's frame.
    }
  }
  return null;
}

/** Space between the panes and what is to their left, or null if nothing is. */
function gapBeside(outer: Element): number | null {
  const { left } = outer.getBoundingClientRect();
  const edges = [...(outer.parentElement?.children ?? [])]
    .filter((e) => e !== outer && widthOf(e) > 0)
    .map((e) => e.getBoundingClientRect().right)
    .filter((right) => right <= left + TOLERANCE);
  return edges.length ? left - Math.max(...edges) : null;
}

interface Applied {
  /** The panel's holder first, then the boxes around it, out to the bar of panes. */
  boxes: HTMLElement[];
  /** What the panel would measure without the override. */
  natural: number;
  /** Everything needed to size each box. */
  extras: { beyond: number; width: number; row: boolean }[];
  gap: number | null;
  since: number;
  /** The natural width once settled. Wider than this means the user is dragging the app's own edge. */
  baseline: number | null;
}

export class NarrowPane {
  private wanted: number | null = null;
  private applied: Applied | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private startedAt = 0;
  private attempts = 0;
  private readonly observer = new MutationObserver(() => this.guard(() => this.appChanged()));

  constructor(
    private readonly session: string,
    private readonly isShowing: () => boolean,
    private readonly onWidenedByUser: (width: number) => void,
    private readonly onUnavailable: () => void,
  ) {}

  static get available(): boolean {
    return !broken;
  }

  static clear = clearNarrow;

  get active(): boolean {
    return this.wanted !== null;
  }

  /** Null goes back to the app's own sizing. */
  set(width: number | null): void {
    if (width === null || broken) {
      this.dispose();
      clearNarrow();
      return;
    }
    this.wanted = width;
    if (this.applied) {
      this.applied.since = Date.now();
      this.guard(() => this.write());
      return;
    }
    this.startedAt = Date.now();
    this.attempts = 0;
    this.timer ??= setInterval(this.check, CHECK_MS);
    this.check();
  }

  /** Stops, but leaves the width in place so it does not jump while the next record loads. */
  dispose(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.observer.disconnect();
    this.applied = null;
    this.wanted = null;
  }

  readonly check = (): void => {
    if (this.wanted === null) return;
    this.guard(() => {
      if (!this.isShowing()) return this.suspend();
      if (!this.applied) return this.apply();
      const { boxes, since, gap, baseline } = this.applied;
      if (!boxes.every((b) => b.isConnected && b.hasAttribute(MARK))) return this.suspend(); // The app redrew. Start again.
      if (Date.now() - since < SETTLED_MS) return;
      const problem = this.problem();
      if (problem) return this.fail(problem);
      const gapNow = gapBeside(boxes[boxes.length - 1]);
      if (gap !== null && gapNow !== null && gapNow > gap + TOLERANCE) return this.fail("the app did not use the space");
      const panel = findPanel(appDocument(), this.session)?.panel;
      // A custom page can be laid out wider than the pane it is in.
      if (panel && widthOf(panel) > (this.wanted as number) + TOLERANCE) return this.fail("the panel's page stayed wider");
      if (baseline === null) this.applied.baseline = this.measure();
    });
  };

  private guard(action: () => void): void {
    try {
      action();
    } catch (e) {
      this.fail(e instanceof Error ? e.message : String(e));
    }
  }

  private suspend(): void {
    this.observer.disconnect();
    this.applied = null;
    this.startedAt = Date.now();
    this.attempts = 0;
    clearNarrow();
  }

  private fail(reason: string): void {
    broken = true;
    this.dispose();
    clearNarrow();
    console.warn(`Better BPF: the panel stays at Power Apps' minimum width, because ${reason}.`);
    this.onUnavailable();
  }

  private apply(): void {
    const holder = findPanel(appDocument(), this.session)?.holder;
    if (!holder || widthOf(holder) < NOT_SHOWN) {
      // Still loading. Meanwhile a width left by the previous record stays, but not for ever.
      if (Date.now() - this.startedAt > GIVE_UP_MS) clearNarrow();
      return;
    }
    clearNarrow();
    // Marking stops any animation, which can change what there is to measure. So look twice.
    this.mark(holder);
    const boxes = this.mark(holder);
    const natural = widthOf(holder);
    const extras = boxes.map((box) => {
      const css = getComputedStyle(box);
      const edges = [css.paddingLeft, css.paddingRight, css.borderLeftWidth, css.borderRightWidth].reduce((sum, v) => sum + (parseFloat(v) || 0), 0);
      const parent = box.parentElement ? getComputedStyle(box.parentElement) : null;
      const beyond = widthOf(box) - natural;
      return {
        beyond,
        width: beyond - (css.boxSizing === "border-box" ? 0 : edges),
        row: Boolean(parent?.display.includes("flex") && parent.flexDirection.startsWith("row")),
      };
    });
    const outer = boxes[boxes.length - 1];
    const right = outer.getBoundingClientRect().right;
    this.applied = { boxes, natural, extras, gap: gapBeside(outer), since: Date.now(), baseline: null };
    this.write();
    const problem = this.problem() ?? (Math.abs(outer.getBoundingClientRect().right - right) > TOLERANCE ? "the panes moved" : null);
    if (problem) {
      this.applied = null;
      clearNarrow();
      if (++this.attempts >= MAX_ATTEMPTS) this.fail(problem);
      return;
    }
    boxes.forEach((box) => this.observer.observe(box, { attributes: true, attributeFilter: ["style", "class"] }));
  }

  /** Marks the boxes that are about as wide as the panel, which are the ones to resize. */
  private mark(holder: HTMLElement): HTMLElement[] {
    const doc = appDocument();
    const limit = widthOf(holder) + MAX_EXTRA;
    const boxes: HTMLElement[] = [];
    for (let e: HTMLElement | null = holder; e && e !== doc.body && widthOf(e) <= limit; e = e.parentElement) boxes.push(e);
    doc.querySelectorAll(`[${MARK}]`).forEach((e) => e.removeAttribute(MARK));
    boxes.forEach((box, i) => box.setAttribute(MARK, String(i)));
    this.writeStyle(boxes.map(() => ""));
    return boxes;
  }

  private write(): void {
    const { extras } = this.applied as Applied;
    this.writeStyle(
      extras.map(
        ({ width, row }) =>
          `width:${width + (this.wanted as number)}px!important;min-width:0!important;max-width:none!important;${row ? "flex:0 0 auto!important;" : ""}`,
      ),
    );
  }

  private writeStyle(rules: string[]): void {
    const doc = appDocument();
    let style = doc.getElementById(STYLE_ID);
    if (!style) {
      style = doc.createElement("style");
      style.id = STYLE_ID;
      doc.head.append(style);
    }
    style.textContent = rules
      .map((rule, i) => `[${MARK}="${i}"]${i ? `:has([${MARK}="0"])` : ""}{transition:none!important;${rule}}`)
      .join("\n");
  }

  private problem(): string | null {
    // Every box, because the panel can shrink inside a pane that does not.
    const { boxes, extras } = this.applied as Applied;
    const held = boxes.every((box, i) => Math.abs(widthOf(box) - extras[i].beyond - (this.wanted as number)) <= TOLERANCE);
    return held ? null : "the pane did not take the width";
  }

  /** What the panel would measure without the override. Nothing is drawn in between. */
  private measure(): number {
    const { boxes } = this.applied as Applied;
    this.writeStyle(boxes.map(() => ""));
    const natural = widthOf(boxes[0]);
    this.write();
    return natural;
  }

  /** The app changed the size of one of the boxes: it was collapsed, or the user is dragging its edge. */
  private appChanged(): void {
    if (!this.applied || this.wanted === null) return;
    if (!this.isShowing()) return this.suspend();
    const natural = this.measure();
    const { baseline } = this.applied;
    if (natural < NOT_SHOWN) return this.suspend();
    if (baseline !== null && natural > baseline + TOLERANCE) {
      this.set(null);
      this.onWidenedByUser(natural);
    }
  }
}
