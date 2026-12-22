import { NarrowPane } from "./narrow";

type State = "open" | "collapsed";

const DEFAULTS: Record<State, number> = { collapsed: 300, open: 400 };
/** With all stages collapsed the numbers alone still work. Fields need more room. */
const MIN: Record<State, number> = { collapsed: 50, open: 300 };
/** The least Power Apps allows by itself. */
const APP_MIN = 300;
/** Narrower than this the panel is not on show, which is not a width to remember. */
const NOT_SHOWN = 40;
/** The most of the window the panel's own handle can take. */
const MAX_SHARE = 0.7;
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
 * collapsed, and remembers each when the user changes it. The panel's own handle reports what
 * the user does. The app's edge does not, so a drag there is any change from the width the
 * content settled at after we set it.
 */
export class PanelWidth {
  private state: State = "collapsed";
  /** What the content measured once settled. Null until it has. It can differ from the pane's own width. */
  private settled: { content: number; window: number } | null = null;
  private content: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly isPaneCollapsed: () => boolean,
    /** Sets the pane's width the supported way. */
    private readonly setPane: (width: number) => void,
    private readonly narrow: NarrowPane,
  ) {}

  /** Where the current drag of the panel's own handle began. */
  private dragFrom: number | null = null;

  static initial(): number {
    return Math.max(APP_MIN, savedWidths().collapsed);
  }

  private current(): number {
    const saved = savedWidths()[this.state];
    return NarrowPane.available ? saved : Math.max(APP_MIN, saved);
  }

  private apply(width: number): void {
    this.setPane(Math.max(APP_MIN, width));
    this.narrow.set(width < APP_MIN ? width : null);
  }

  private save(width: number): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...savedWidths(), [this.state]: Math.max(MIN[this.state], Math.round(width)) }));
    } catch {
      // Storage is blocked or full. The width still applies until the panel is next resized.
    }
  }

  /** The user is dragging the panel's own handle, and has made it this much wider since the drag began. */
  resize(by: number, done: boolean): void {
    if (this.dragFrom === null) {
      this.remember();
      this.dragFrom = this.current();
    }
    const least = NarrowPane.available ? MIN[this.state] : APP_MIN;
    const most = Math.max(APP_MIN, windowWidth() * MAX_SHARE);
    const width = Math.min(most, Math.max(least, this.dragFrom + by));
    this.settled = null;
    this.apply(width);
    if (done) {
      this.dragFrom = null;
      if (by !== 0) this.save(width);
    }
    this.wait();
  }

  /** The user dragged the app's own edge while the panel was narrower than the app allows. */
  widened(width: number): void {
    this.save(width);
    this.content = width;
    this.settled = { content: width, window: windowWidth() };
    this.wait();
  }

  /** The panel could not be made narrower than the app allows, so it is at the app's minimum. */
  narrowFailed(): void {
    this.settled = null;
    this.wait();
  }

  show(stageOpen: boolean): void {
    this.remember();
    this.state = stageOpen ? "open" : "collapsed";
    this.settled = null;
    this.dragFrom = null;
    this.apply(this.current());
    this.wait();
  }

  /** The panel's content is now this wide. */
  measured(content: number): void {
    this.content = content;
    this.narrow.check();
    this.wait();
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.remember();
    this.narrow.dispose();
  }

  private wait(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.remember(true), STABLE_MS);
  }

  private remember(stable = false): void {
    if (this.content === null) return;
    const now = { content: this.content, window: windowWidth() };
    if (now.content < NOT_SHOWN || this.isPaneCollapsed() || this.narrow.active || this.dragFrom !== null) {
      this.settled = null;
      return;
    }
    if (this.settled && this.settled.window === now.window && this.settled.content !== now.content) {
      this.save(this.current() + now.content - this.settled.content);
    }
    if (stable) this.settled = now;
  }
}
