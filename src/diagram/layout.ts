/** Places cards in columns from left to right and routes the lines around them. */
export const CARD_WIDTH = 300;
const COLUMN_GAP = 90;
const CARD_GAP = 28;
const LINE_GAP = 20;
/** How far below a card's top the lines arrive. */
const ENTRY = 26;

export interface Card {
  id: string;
  height: number;
}
export interface Line {
  id: string;
  from: string;
  to: string;
  /** How far below the card's top the line leaves. */
  exit: number;
}
export interface Layout {
  cards: Map<string, { x: number; y: number }>;
  lines: { id: string; path: string }[];
  width: number;
  height: number;
}

/** A card, or the place where a line passes through a column between cards. */
interface Item {
  id: string;
  rank: number;
  height: number;
  y: number;
  isCard: boolean;
}
interface Segment {
  a: Item;
  b: Item;
  exit: number;
}

const average = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / list.length;

/** Expects no loops, which config validation guarantees. */
export function arrange(cards: Card[], lines: Line[]): Layout {
  const items = new Map<string, Item>(cards.map((c) => [c.id, { ...c, rank: 0, y: 0, isCard: true }]));
  const item = (id: string) => items.get(id) as Item;
  for (let pass = 0; pass < cards.length; pass++)
    for (const l of lines) item(l.to).rank = Math.max(item(l.to).rank, item(l.from).rank + 1);

  const columns: Item[][] = [];
  const add = (i: Item) => (columns[i.rank] ??= []).push(i);
  [...items.values()].forEach(add);
  const segments: Segment[] = [];
  const routes = lines.map((line) => {
    const route = [item(line.from)];
    for (let rank = route[0].rank + 1; rank < item(line.to).rank; rank++) {
      const pass = { id: `${line.id}@${rank}`, rank, height: 0, y: 0, isCard: false };
      add(pass);
      route.push(pass);
    }
    route.push(item(line.to));
    route.slice(1).forEach((b, i) => segments.push({ a: route[i], b, exit: i === 0 ? line.exit : 0 }));
    return { id: line.id, route, exit: line.exit };
  });

  sortColumns(columns, segments);
  setHeights(columns, segments);

  const x = (rank: number) => rank * (CARD_WIDTH + COLUMN_GAP);
  const top = Math.min(...[...columns.flat()].map((i) => i.y));
  columns.flat().forEach((i) => (i.y -= top));
  return {
    cards: new Map(cards.map((c) => [c.id, { x: x(item(c.id).rank), y: item(c.id).y }])),
    lines: routes.map(({ id, route, exit }) => {
      let path = `M${x(route[0].rank) + CARD_WIDTH},${route[0].y + exit}`;
      route.slice(1).forEach((to, i) => {
        const [fromX, fromY] = [x(route[i].rank) + CARD_WIDTH, route[i].y + (i === 0 ? exit : 0)];
        const [toX, toY] = [x(to.rank), to.y + (to.isCard ? ENTRY : 0)];
        path += ` C${fromX + COLUMN_GAP / 2},${fromY} ${toX - COLUMN_GAP / 2},${toY} ${toX},${toY}`;
        if (!to.isCard) path += ` L${toX + CARD_WIDTH},${toY}`;
      });
      return { id, path };
    }),
    width: x(columns.length - 1) + CARD_WIDTH,
    height: Math.max(...columns.flat().map((i) => i.y + i.height)),
  };
}

/** Orders each column by where its lines come from and go to, and keeps the order with the fewest crossings. */
function sortColumns(columns: Item[][], segments: Segment[]): void {
  const place = new Map<Item, number>();
  const number = () => columns.forEach((c) => c.forEach((i, n) => place.set(i, n)));
  const start = (s: Segment) => (place.get(s.a) as number) + (s.a.height ? s.exit / s.a.height : 0.5);
  const end = (s: Segment) => place.get(s.b) as number;
  const crossings = () => {
    let count = 0;
    segments.forEach((s, i) => {
      for (const t of segments.slice(i + 1)) if (s.a.rank === t.a.rank && (start(s) - start(t)) * (end(s) - end(t)) < 0) count++;
    });
    return count;
  };
  number();
  let best = columns.map((c) => [...c]);
  let fewest = crossings();
  for (let sweep = 0; sweep < 12 && fewest > 0; sweep++) {
    const forwards = sweep % 2 === 0;
    for (const column of forwards ? columns : [...columns].reverse()) {
      const wanted = new Map(
        column.map((i) => {
          const near = segments.filter((s) => (forwards ? s.b : s.a) === i).map(forwards ? start : end);
          return [i, near.length ? average(near) : (place.get(i) as number)];
        }),
      );
      column.sort((p, q) => (wanted.get(p) as number) - (wanted.get(q) as number));
      number();
    }
    const count = crossings();
    if (count < fewest) [fewest, best] = [count, columns.map((c) => [...c])];
  }
  best.forEach((c, i) => (columns[i] = c));
}

/** Moves cards towards the ones they connect to, without changing the order or overlapping. */
function setHeights(columns: Item[][], segments: Segment[]): void {
  for (let pass = 0; pass < 7; pass++) {
    const forwards = pass % 2 === 0;
    for (const column of forwards ? columns : [...columns].reverse()) {
      const wanted = column.map((i) => {
        const near = segments.filter((s) => (forwards ? s.b : s.a) === i);
        const entry = i.isCard ? ENTRY : 0;
        if (near.length === 0) return i.y;
        return average(near.map((s) => (forwards ? s.a.y + s.exit - entry : s.b.y + (s.b.isCard ? ENTRY : 0) - s.exit)));
      });
      let free = -Infinity;
      column.forEach((i, n) => {
        const before = column[n - 1];
        if (before) free = before.y + before.height + (before.isCard || i.isCard ? CARD_GAP : LINE_GAP);
        i.y = Math.max(wanted[n], free);
      });
      const shift = average(column.map((i, n) => wanted[n] - i.y));
      column.forEach((i) => (i.y += shift));
    }
  }
}
