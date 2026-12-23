import type { Card } from '../cards';
import { Rng } from '../rng';
import { cents, closeRound, type HouseBase, put, type SeatIn, seat } from './types';

export type BacSpot = 'player' | 'banker' | 'tie' | 'ppair' | 'bpair';
export const BAC_SPOTS: BacSpot[] = ['player', 'banker', 'tie', 'ppair', 'bpair'];
export const SPOT_NAME: Record<BacSpot, string> = { player: 'Player', banker: 'Banker', tie: 'Tie', ppair: 'Player pair', bpair: 'Banker pair' };
export interface BacRules {
  decks: number;
  /** five: 5% commission. six: no commission, but banker wins with 6 pay half. */
  banker: 'five' | 'six';
  tie: 8 | 9;
  pairs: boolean;
}
export interface BacState extends HouseBase {
  game: 'baccarat';
  rules: BacRules;
  phase: 'bet' | 'done';
  shoe: Card[];
  player: Card[];
  banker: Card[];
  winner: 'player' | 'banker' | 'tie' | null;
  history: ('player' | 'banker' | 'tie')[];
}

/** Ace is 1, tens and faces are 0. Cards are numbered as in the poker engine: 2 is rank 0. */
export const value = (c: Card) => {
  const r = c >> 2;
  return r === 12 ? 1 : r >= 8 ? 0 : r + 2;
};
export const total = (cs: Card[]) => cs.reduce((a, c) => a + value(c), 0) % 10;

/** The banker's rule. `third` is the value of the player's third card, or null when they stood. */
export function bankerDraws(banker: number, third: number | null): boolean {
  if (banker >= 7) return false;
  if (third === null) return banker <= 5;
  if (banker <= 2) return true;
  return [[], [], [], [0, 1, 2, 3, 4, 5, 6, 7, 9], [2, 3, 4, 5, 6, 7], [4, 5, 6, 7], [6, 7]][banker]!.includes(third);
}

export function pay(spot: BacSpot, stake: number, winner: 'player' | 'banker' | 'tie', bankerTotal: number, pairs: { p: boolean; b: boolean }, r: BacRules): number {
  switch (spot) {
    case 'player': return winner === 'player' ? stake * 2 : winner === 'tie' ? stake : 0;
    case 'banker': return winner === 'tie' ? stake : winner === 'banker' ? stake + stake * (r.banker === 'five' ? 0.95 : bankerTotal === 6 ? 0.5 : 1) : 0;
    case 'tie': return winner === 'tie' ? stake * (r.tie + 1) : 0;
    case 'ppair': return pairs.p ? stake * 12 : 0;
    default: return pairs.b ? stake * 12 : 0;
  }
}

export interface BacOdds {
  player: number;
  banker: number;
  tie: number;
  /** Banker wins holding exactly 6. */
  bankerSix: number;
}
const cache = new Map<number, BacOdds>();
/** Every possible deal from a full shoe, counted card by card. */
export function odds(decks: number): BacOdds {
  const hit = cache.get(decks);
  if (hit) return hit;
  const n = Array.from({ length: 10 }, (_, v) => (v === 0 ? 16 : 4) * decks);
  let left = 52 * decks;
  const out: BacOdds = { player: 0, banker: 0, tie: 0, bankerSix: 0 };
  const draw = (v: number, p: number, next: (p: number) => void) => {
    if (!n[v]) return;
    const q = (p * n[v]!) / left;
    n[v]!--;
    left--;
    next(q);
    n[v]!++;
    left++;
  };
  const end = (p: number, b: number, q: number) => {
    if (p === b) out.tie += q;
    else if (p > b) out.player += q;
    else {
      out.banker += q;
      if (b === 6) out.bankerSix += q;
    }
  };
  // Two-card totals only depend on the pair of values, so order within a hand can be folded away.
  for (let a = 0; a < 10; a++) draw(a, 1, (q1) => { for (let b = a; b < 10; b++) draw(b, q1 * (a === b ? 1 : 2), (q2) => {
    const p2 = (a + b) % 10;
    for (let c = 0; c < 10; c++) draw(c, q2, (q3) => { for (let d = c; d < 10; d++) draw(d, q3 * (c === d ? 1 : 2), (q4) => {
      const b2 = (c + d) % 10;
      if (p2 >= 8 || b2 >= 8) return end(p2, b2, q4);
      const banker = (p: number, third: number | null, q: number) => {
        if (!bankerDraws(b2, third)) return end(p, b2, q);
        for (let f = 0; f < 10; f++) draw(f, q, (z) => end(p, (b2 + f) % 10, z));
      };
      if (p2 >= 6) return banker(p2, null, q4);
      for (let e = 0; e < 10; e++) draw(e, q4, (q5) => banker((p2 + e) % 10, e, q5));
    }); });
  }); });
  cache.set(decks, out);
  return out;
}
export function edge(spot: BacSpot, r: BacRules): number {
  const o = odds(r.decks);
  switch (spot) {
    case 'player': return o.banker - o.player;
    case 'banker': return o.player - (r.banker === 'five' ? o.banker * 0.95 : o.banker - o.bankerSix / 2);
    case 'tie': return 1 - o.tie * (r.tie + 1);
    default: return 1 - ((4 * r.decks - 1) / (52 * r.decks - 1)) * 12;
  }
}

export function newBaccarat(o: { level: number; rules: BacRules; min: number; max: number; bank: number; players: SeatIn[]; rng: Rng }): BacState {
  return { v: 1, game: 'baccarat', level: o.level, rules: o.rules, rng: o.rng.s, round: 0, min: o.min, max: o.max, hero: 0, seats: o.players.map((p, i) => seat(i, p, o.bank)), phase: 'bet', shoe: [], player: [], banker: [], winner: null, history: [] };
}
export function betBaccarat(g: BacState, id: number, spot: string, amount: number): boolean {
  if (g.phase !== 'bet' || !BAC_SPOTS.includes(spot as BacSpot) || (/pair/.test(spot) && !g.rules.pairs)) return false;
  if ((g.seats[id]!.bets[spot] ?? 0) + amount > (spot === 'player' || spot === 'banker' ? g.max : g.max / 5)) return false;
  return put(g.seats[id]!, spot, amount);
}

export function deal(g: BacState) {
  const rng = new Rng(g.rng);
  if (g.shoe.length < 20) {
    g.shoe = rng.shuffle(Array.from({ length: 52 * g.rules.decks }, (_, i) => i % 52));
    g.history = [];
  }
  const next = () => g.shoe.pop()!;
  const [p1, b1, p2, b2] = [next(), next(), next(), next()];
  g.player = [p1, p2];
  g.banker = [b1, b2];
  if (total(g.player) < 8 && total(g.banker) < 8) {
    let third: number | null = null;
    if (total(g.player) <= 5) {
      const c = next();
      g.player.push(c);
      third = value(c);
    }
    if (bankerDraws(total(g.banker), third)) g.banker.push(next());
  }
  const p = total(g.player);
  const b = total(g.banker);
  g.winner = p === b ? 'tie' : p > b ? 'player' : 'banker';
  g.history = [g.winner, ...g.history].slice(0, 120);
  g.round++;
  g.phase = 'done';
  const pairs = { p: p1 >> 2 === p2 >> 2, b: b1 >> 2 === b2 >> 2 };
  for (const s of g.seats) {
    let stake = 0;
    let back = 0;
    for (const [spot, x] of Object.entries(s.bets)) {
      stake += x;
      back += cents(pay(spot as BacSpot, x, g.winner, b, pairs, g.rules));
    }
    s.last = s.bets;
    s.bets = {};
    s.bank = cents(s.bank + back);
    if (stake) closeRound(s, back - stake, g.min);
    else s.net = 0;
  }
}
