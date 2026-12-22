type State = "open" | "collapsed";

const DEFAULTS: Record<State, number> = { collapsed: 300, open: 400 };
/** With all stages collapsed the numbers alone still work. Fields need more room. Power Apps may set a higher limit. */
const MIN: Record<State, number> = { collapsed: 50, open: 300 };
/** Narrower than this the panel is not on show, which is not a width to remember. */
const NOT_SHOWN = 40;
/** A width counts once it has held this long, so animations and drags in progress do not. */
const STABLE_MS = 600;
/** Local storage: remembered for this user's browser, on every record and table. */
const STORAGE_KEY = "ach_bpfpanel_widths";

function savedWidths(): Record<State, number> {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Record<State, unknown>>;
    const pick = (state: State) => {
      const width = saved[state];
      return typeof width === "number" && width >= MIN[state] ? width : DEFAULTS[state];
    };
    return { open: pick("open"), collapsed: pick("collapsed") };
  } catch {
    return { ...DEFAULTS };
  }
}

const windowWidth = () => {
  try {
    return (window.top ?? window).innerWidth;
  } catch {
    return 0;
  }
};

/**
 * Sizes the panel, with one width for when a stage is open and one for when all are
 * collapsed, and remembers each when the user drags the edge. The platform does not report
 * drags, so a drag is any change from the width the content settled at after we set it.
 */
export class PanelWidth {
  private state: State = "collapsed";
  /** What the content measured once settled. Null until it has. It can differ from the pane's own width. */
  private settled: { content: number; window: number } | null = null;
  private content: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly isPaneCollapsed: () => boolean,
    private readonly apply: (width: number) => void,
  ) {}

  static initial(): number {
    return savedWidths().collapsed;
  }

  show(stageOpen: boolean): void {
    this.remember();
    this.state = stageOpen ? "open" : "collapsed";
    this.settled = null;
    this.apply(savedWidths()[this.state]);
    this.wait();
  }

  /** The panel's content is now this wide. */
  measured(content: number): void {
    this.content = content;
    this.wait();
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.remember();
  }

  private wait(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.remember(true), STABLE_MS);
  }

  private remember(stable = false): void {
    if (this.content === null) return;
    const now = { content: this.content, window: windowWidth() };
    if (now.content < NOT_SHOWN || this.isPaneCollapsed()) {
      this.settled = null;
      return;
    }
    if (this.settled && this.settled.window === now.window && this.settled.content !== now.content) {
      const widths = savedWidths();
      widths[this.state] = Math.max(MIN[this.state], Math.round(widths[this.state] + now.content - this.settled.content));
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(widths));
      } catch {
        // Storage is blocked or full. The width still applies until the panel is next resized.
      }
    }
    if (stable) this.settled = now;
  }
}
