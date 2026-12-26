import { type Card, newDeck, rankOf, suitOf } from '../cards';
import { Rng } from '../rng';
import type { Advice, FamilyBase } from './types';

/** Klondike, the solitaire everyone knows. Aces count low here: rank 0 is an ace. */
export interface Column {
  down: Card[];
  up: Card[];
}
export interface PatienceState extends FamilyBase {
  game: 'patience';
  cols: Column[];
  /** Next card last. */
  stock: Card[];
  waste: Card[];
  /** Cards on each suit's pile. */
  found: number[];
  draw: 1 | 3;
  moves: number;
  passes: number;
  phase: 'play' | 'need' | 'won';
  /** Real cards that were just turned over and still need a name. */
  need: { col: number } | { stock: number } | null;
  /** Moves since anything new happened, to notice when you are going round in circles. */
  idle: number;
}
export type Spot = 'w' | `c${number}` | `f${number}`;
export type PMove = { t: 'draw' } | { t: 'move'; from: Spot; n: number; to: Spot };

/** Ace 0 to king 12. */
export const low = (c: Card) => (rankOf(c) + 1) % 13;
const red = (c: Card) => suitOf(c) === 1 || suitOf(c) === 2;

export function newPatience(o: { draw: 1 | 3; manual?: boolean; up?: Card[]; rng?: Rng }): PatienceState {
  const rng = o.rng ?? Rng.random();
  const deck = o.manual ? Array.from({ length: 52 }, () => -1) : rng.shuffle(newDeck());
  if (o.manual && o.up?.length !== 7) throw new Error('Pick 7 cards');
  const cols = Array.from({ length: 7 }, (_, i) => ({ down: deck.splice(0, i), up: o.manual ? [(deck.pop(), o.up![i]!)] : deck.splice(0, 1) }));
  return { v: 1, game: 'patience', manual: !!o.manual, rng: [...rng.s], cols, stock: deck, waste: [], found: [0, 0, 0, 0], draw: o.draw, moves: 0, passes: 0, phase: 'play', need: null, idle: 0 };
}

export const fitsCol = (c: Card, col: Column) => {
  const top = col.up.at(-1);
  return top === undefined ? !col.down.length && low(c) === 12 : red(c) !== red(top) && low(c) === low(top) - 1;
};
export const fitsFound = (g: PatienceState, c: Card) => g.found[suitOf(c)] === low(c);

const lift = (g: PatienceState, from: Spot, n: number): Card[] => {
  if (from === 'w') return g.waste.slice(-1);
  const i = Number(from.slice(1));
  if (from[0] === 'f') return g.found[i] ? [((g.found[i]! - 1 + 12) % 13) * 4 + i] : [];
  return g.cols[i]!.up.slice(-n);
};

export function allowed(g: PatienceState, m: PMove): boolean {
  if (g.phase !== 'play') return false;
  if (m.t === 'draw') return g.stock.length + g.waste.length > 0;
  const cards = lift(g, m.from, m.n);
  const c = cards[0];
  if (c === undefined || c < 0 || cards.length !== m.n || m.from === m.to) return false;
  return m.to[0] === 'f' ? m.n === 1 && m.from[0] !== 'f' && Number(m.to.slice(1)) === suitOf(c) && fitsFound(g, c) : m.to[0] === 'c' && fitsCol(c, g.cols[Number(m.to.slice(1))]!);
}

export function movePatience(g: PatienceState, m: PMove) {
  if (!allowed(g, m)) throw new Error('That card does not fit there');
  g.moves++;
  g.idle++;
  if (m.t === 'draw') {
    if (!g.stock.length) {
      g.stock = g.waste.reverse();
      g.waste = [];
      g.passes++;
      return;
    }
    const n = Math.min(g.draw, g.stock.length);
    const got = g.stock.splice(-n).reverse();
    g.waste.push(...got);
    if (got.includes(-1)) {
      g.need = { stock: n };
      g.phase = 'need';
    }
    return;
  }
  const cards = lift(g, m.from, m.n);
  if (m.from === 'w') g.waste.pop();
  else if (m.from[0] === 'f') g.found[Number(m.from.slice(1))]!--;
  else g.cols[Number(m.from.slice(1))]!.up.splice(-m.n);
  if (m.to[0] === 'f') g.found[Number(m.to.slice(1))]!++;
  else g.cols[Number(m.to.slice(1))]!.up.push(...cards);
  if (m.from[0] === 'w' || m.to[0] === 'f') g.idle = 0;
  if (m.from[0] === 'c') {
    const i = Number(m.from.slice(1));
    const col = g.cols[i]!;
    if (!col.up.length && col.down.length) {
      const c = col.down.pop()!;
      col.up.push(c);
      g.idle = 0;
      if (c < 0) {
        g.need = { col: i };
        g.phase = 'need';
      }
    }
  }
  if (g.found.every((x) => x === 13)) g.phase = 'won';
}

export const needed = (g: PatienceState) => (!g.need ? 0 : 'col' in g.need ? 1 : g.need.stock);
/** At a real table: name the cards just turned over, first turned first. */
export function nameCards(g: PatienceState, cards: Card[]) {
  if (!g.need || cards.length !== needed(g)) throw new Error(`Pick ${needed(g)} cards`);
  if ('col' in g.need) g.cols[g.need.col]!.up = cards;
  else g.waste.splice(-cards.length, cards.length, ...cards);
  g.need = null;
  g.phase = 'play';
}

/** Every card whose place is known. */
export const seenPatience = (g: PatienceState): Card[] => [
  ...g.cols.flatMap((c) => [...c.down, ...c.up]), ...g.stock, ...g.waste, ...g.found.flatMap((n, u) => Array.from({ length: n }, (_, k) => ((k + 12) % 13) * 4 + u)),
].filter((c) => c >= 0);

export function movesPatience(g: PatienceState): PMove[] {
  const out: PMove[] = [];
  const from: { s: Spot; n: number; c: Card }[] = [];
  const w = g.waste.at(-1);
  if (w !== undefined) from.push({ s: 'w', n: 1, c: w });
  g.cols.forEach((c, i) => c.up.forEach((x, k) => from.push({ s: `c${i}`, n: c.up.length - k, c: x })));
  for (const f of from) {
    const m: PMove = { t: 'move', from: f.s, n: f.n, to: `f${suitOf(f.c)}` };
    if (f.n === 1 && allowed(g, m)) out.push(m);
    let empty = false;
    g.cols.forEach((col, i) => {
      const bare = !col.up.length && !col.down.length;
      if (bare && empty) return;
      const x: PMove = { t: 'move', from: f.s, n: f.n, to: `c${i}` };
      if (allowed(g, x)) {
        out.push(x);
        empty ||= bare;
      }
    });
  }
  return out;
}

/** Both cards that could still sit on this one are safely away. */
const safe = (g: PatienceState, c: Card) => low(c) < 2 || g.found.every((n, u) => (u === 1 || u === 2) === red(c) || n >= low(c));

/** What a careful player would do next, or null when only going round the stock is left and it has not helped. */
export function hintPatience(g: PatienceState): Advice<PMove> | null {
  const ms = movesPatience(g).filter((m) => m.t === 'move');
  let best: { x: number; a: Advice<PMove> } | null = null;
  const kings = [...g.waste.slice(-1), ...g.cols.filter((c) => c.down.length).map((c) => c.up[0]!)].filter((c) => c !== undefined && low(c) === 12).length;
  for (const m of ms) if (m.t === 'move') {
    const c = lift(g, m.from, m.n)[0]!;
    const col = m.from[0] === 'c' ? g.cols[Number(m.from.slice(1))]! : null;
    const whole = col ? col.up.length === m.n : false;
    let x = -1;
    let why = '';
    if (m.to[0] === 'f') {
      x = safe(g, c) ? 100 : whole && col!.down.length ? 78 : 56;
      why = safe(g, c) ? 'Nothing will need this card again, so it can go up.' : whole && col!.down.length ? 'It goes up and turns over a hidden card.' : 'It builds the pile, and you can bring it back if you need to.';
    } else if (col && whole && col.down.length) {
      x = 70 + col.down.length;
      why = 'It turns over a hidden card, and that is how the game opens up.';
    } else if (col && whole && !col.down.length && kings && low(c) !== 12) {
      x = 60;
      why = 'It frees a column for a king.';
    } else if (m.from === 'w') {
      x = low(c) === 12 ? 58 : 50;
      why = low(c) === 12 ? 'A king is the only card that can start an empty column.' : 'It takes a card out of the stock and gives you a new place to build.';
    } else if (col && !whole) {
      // Splitting a run only helps when it lets the card under it go up.
      const under = col.up[col.up.length - m.n - 1]!;
      if (fitsFound(g, under)) {
        x = 55;
        why = 'It frees the card below, which can go up.';
      }
    }
    if (x > (best?.x ?? 0)) best = { x, a: { move: m, label: 'Move this card', why } };
  }
  if (best) return best.a;
  const round = Math.ceil((g.stock.length + g.waste.length) / g.draw) + 1;
  if (g.stock.length + g.waste.length > 0 && g.idle <= round * 1.5) return { move: { t: 'draw' }, label: g.stock.length ? 'Turn over the stock' : 'Go through the stock again', why: 'Nothing on the table helps right now.' };
  return null;
}

/** All cards are face up and the rest plays itself. */
export const solved = (g: PatienceState) => g.phase === 'play' && g.cols.every((c) => !c.down.length) && !g.stock.length && g.waste.length <= 1;
export function finishStep(g: PatienceState): PMove | null {
  return movesPatience(g).find((m) => m.t === 'move' && m.to[0] === 'f') ?? null;
}
