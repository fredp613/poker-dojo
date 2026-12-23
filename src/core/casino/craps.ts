import { Rng } from '../rng';
import { cents, closeRound, type HouseBase, put, type SeatIn, seat } from './types';

export type Point = 4 | 5 | 6 | 8 | 9 | 10;
export const POINTS: Point[] = [4, 5, 6, 8, 9, 10];
/** Ways to roll each total with two dice. */
export const WAYS = [0, 0, 1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1];

export interface CrapsRules {
  /** Most odds allowed behind a line bet, as a multiple of it. 345 is the 3-4-5 rule. */
  odds: 1 | 2 | 345 | 10;
  /** What the field pays on 12. */
  field12: 2 | 3;
}
export interface CrapsState extends HouseBase {
  game: 'craps';
  rules: CrapsRules;
  phase: 'bet' | 'done';
  point: Point | null;
  dice: [number, number];
  shooter: number;
  /** Rolls since the last seven-out. */
  rolls: number;
  history: number[];
}

/** True odds against making a point before a seven: [win, stake]. */
export const TRUE_ODDS: Record<Point, [number, number]> = { 4: [2, 1], 5: [3, 2], 6: [6, 5], 8: [6, 5], 9: [3, 2], 10: [2, 1] };
const PLACE: Record<Point, [number, number]> = { 4: [9, 5], 5: [7, 5], 6: [7, 6], 8: [7, 6], 9: [7, 5], 10: [9, 5] };

interface Spot {
  name: string;
  pays: string;
  /** Average loss per unit once the bet is decided. */
  edge(r: CrapsRules): number;
}
const makeBeforeSeven = (p: number) => WAYS[p]! / (WAYS[p]! + 6);
const line = 1 - 2 * (8 / 36 + POINTS.reduce((a, p) => a + (WAYS[p]! / 36) * makeBeforeSeven(p), 0));
/** Don't pass wins on 2 and 3, pushes 12, then needs a seven before the point. */
const dont = 8 / 36 + POINTS.reduce((a, p) => a + (WAYS[p]! / 36) * makeBeforeSeven(p), 0) - (3 / 36 + POINTS.reduce((a, p) => a + (WAYS[p]! / 36) * (1 - makeBeforeSeven(p)), 0));
const placeEdge = (p: Point) => -(makeBeforeSeven(p) * (PLACE[p][0] / PLACE[p][1]) - (1 - makeBeforeSeven(p)));
const hardEdge = (p: number, pay: number) => -((1 / (WAYS[p]! + 6)) * (pay + 1) - 1);
const once = (ways: number, pay: number) => -((ways / 36) * (pay + 1) - 1);

export const SPOTS: Record<string, Spot> = {
  pass: { name: 'Pass line', pays: '1 to 1', edge: () => line }, dpass: { name: 'Don’t pass', pays: '1 to 1', edge: () => dont },
  come: { name: 'Come', pays: '1 to 1', edge: () => line }, dcome: { name: 'Don’t come', pays: '1 to 1', edge: () => dont },
  odds: { name: 'Odds', pays: 'true odds', edge: () => 0 }, lay: { name: 'Lay odds', pays: 'true odds', edge: () => 0 },
  field: { name: 'Field', pays: '1 to 1, more on 2 and 12', edge: (r) => -((14 + 2 + r.field12) / 36 - 20 / 36) },
  any7: { name: 'Any seven', pays: '4 to 1', edge: () => once(6, 4) }, craps: { name: 'Any craps', pays: '7 to 1', edge: () => once(4, 7) }, yo: { name: 'Eleven', pays: '15 to 1', edge: () => once(2, 15) },
  ...Object.fromEntries(POINTS.map((p) => [`p${p}`, { name: `Place ${p}`, pays: PLACE[p].join(' to '), edge: () => placeEdge(p) }])),
  ...Object.fromEntries(([[4, 7], [6, 9], [8, 9], [10, 7]] as const).map(([p, k]) => [`h${p}`, { name: `Hard ${p}`, pays: `${k} to 1`, edge: () => hardEdge(p, k) }])),
};
const pointOf = (spot: string) => Number(spot.replace(/\D/g, '')) as Point;
/** Names for bets that have moved to a number, such as a come bet on 6. */
export function spotName(spot: string): string {
  if (/^come\d/.test(spot)) return `Come bet on ${pointOf(spot)}`;
  if (/^dcome\d/.test(spot)) return `Don’t come on ${pointOf(spot)}`;
  return SPOTS[spot]?.name ?? spot;
}
export const edge = (spot: string, r: CrapsRules) => (/^d?come\d/.test(spot) ? SPOTS[spot.replace(/\d+/, '')]! : SPOTS[spot]!).edge(r);

export const maxOdds = (r: CrapsRules, p: Point) => (r.odds === 345 ? { 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3 }[p] : r.odds);

/** Why a bet cannot be made right now, or null when it can. */
export function problem(g: CrapsState, id: number, spot: string, amount: number): string | null {
  const b = g.seats[id]!.bets;
  if (!SPOTS[spot]) return 'That is not a bet here.';
  if (g.phase !== 'bet') return 'Wait for the dice.';
  if ((spot === 'pass' || spot === 'dpass') && g.point) return 'The line closes once there is a point. Bet Come instead.';
  if ((spot === 'come' || spot === 'dcome') && !g.point) return 'Come bets open once there is a point.';
  if (spot === 'odds') {
    if (!g.point || !b.pass) return 'Odds go behind a pass line bet, once there is a point.';
    const cap = b.pass * maxOdds(g.rules, g.point);
    if ((b.odds ?? 0) + amount > cap) return `Odds are limited to ${maxOdds(g.rules, g.point)} times your line bet here.`;
  }
  if (spot === 'lay') {
    if (!g.point || !b.dpass) return 'Laying odds goes behind a don’t pass bet, once there is a point.';
    const [w, s] = TRUE_ODDS[g.point];
    if ((b.lay ?? 0) + amount > (b.dpass * maxOdds(g.rules, g.point) * w) / s) return 'That is more than this table lets you lay.';
  }
  if ((b[spot] ?? 0) + amount > g.max) return 'That is over the table limit.';
  if (amount > g.seats[id]!.bank) return 'You do not have enough for that.';
  return null;
}
export const betCraps = (g: CrapsState, id: number, spot: string, amount: number) => !problem(g, id, spot, amount) && put(g.seats[id]!, spot, amount);
/** A pass line or come bet stays once it has a number. */
export const locked = (g: CrapsState, spot: string) => (spot === 'pass' && !!g.point) || /^come\d/.test(spot);

export function newCraps(o: { level: number; rules: CrapsRules; min: number; max: number; bank: number; players: SeatIn[]; rng: Rng }): CrapsState {
  return { v: 1, game: 'craps', level: o.level, rules: o.rules, rng: o.rng.s, round: 0, min: o.min, max: o.max, hero: 0, seats: o.players.map((p, i) => seat(i, p, o.bank)), phase: 'bet', point: null, dice: [3, 4], shooter: 0, rolls: 0, history: [] };
}

export interface Settled {
  spot: string;
  stake: number;
  /** Money handed back, stake included. Undefined means the bet moved or stays. */
  back: number;
  to?: string;
}
type Verdict = { back: number } | { to: string } | null;

/** What one roll does to one bet. Null leaves it where it is. */
export function judge(spot: string, x: number, a: number, b: number, point: Point | null, r: CrapsRules): Verdict {
  const t = a + b;
  const win = (num: number, den = 1) => ({ back: x + (x * num) / den });
  const lose = { back: 0 };
  const push = { back: x };
  const hard = a === b;
  const isPoint = (POINTS as number[]).includes(t);
  switch (spot) {
    case 'pass':
      if (!point) return t === 7 || t === 11 ? win(1) : t === 2 || t === 3 || t === 12 ? lose : null;
      return t === point ? win(1) : t === 7 ? lose : null;
    case 'dpass':
      if (!point) return t === 7 || t === 11 ? lose : t === 12 ? push : t === 2 || t === 3 ? win(1) : null;
      return t === 7 ? win(1) : t === point ? lose : null;
    case 'odds': return t === point ? win(...TRUE_ODDS[point!]) : t === 7 ? lose : null;
    case 'lay': return t === 7 ? win(TRUE_ODDS[point!][1], TRUE_ODDS[point!][0]) : t === point ? lose : null;
    case 'come': return t === 7 || t === 11 ? win(1) : t === 2 || t === 3 || t === 12 ? lose : isPoint ? { to: `come${t}` } : null;
    case 'dcome': return t === 7 || t === 11 ? lose : t === 12 ? push : t === 2 || t === 3 ? win(1) : { to: `dcome${t}` };
    case 'field': return t === 2 ? win(2) : t === 12 ? win(r.field12) : [3, 4, 9, 10, 11].includes(t) ? win(1) : lose;
    case 'any7': return t === 7 ? win(4) : lose;
    case 'craps': return t === 2 || t === 3 || t === 12 ? win(7) : lose;
    case 'yo': return t === 11 ? win(15) : lose;
    default:
  }
  const p = pointOf(spot);
  if (/^come\d/.test(spot)) return t === p ? win(1) : t === 7 ? lose : null;
  if (/^dcome\d/.test(spot)) return t === 7 ? win(1) : t === p ? lose : null;
  if (spot[0] === 'h') return t === p ? (hard ? win(p === 4 || p === 10 ? 7 : 9) : lose) : t === 7 ? lose : null;
  // Place bets rest on the come-out roll, as in most casinos.
  if (spot[0] === 'p') return !point ? null : t === p ? win(...PLACE[p]) : t === 7 ? lose : null;
  return null;
}

export function roll(g: CrapsState): { total: number; settled: Settled[][]; made: boolean; out: boolean } {
  const rng = new Rng(g.rng);
  const a = rng.int(6) + 1;
  const b = rng.int(6) + 1;
  const t = a + b;
  g.dice = [a, b];
  g.round++;
  g.rolls++;
  g.history = [t, ...g.history].slice(0, 60);
  const settled = g.seats.map((s) => {
    const list: Settled[] = [];
    const next: Record<string, number> = {};
    let net = 0;
    s.last = { ...s.bets };
    for (const [spot, x] of Object.entries(s.bets)) {
      const v = judge(spot, x, a, b, g.point, g.rules);
      if (!v) next[spot] = (next[spot] ?? 0) + x;
      else if ('to' in v) {
        next[v.to] = (next[v.to] ?? 0) + x;
        list.push({ spot, stake: x, back: x, to: v.to });
      } else {
        // A place bet that wins stays up and hands over only the winnings.
        const stays = /^p\d/.test(spot) && v.back > x;
        const back = cents(v.back);
        net += back - x;
        if (stays) next[spot] = (next[spot] ?? 0) + x;
        s.bank = cents(s.bank + (stays ? back - x : back));
        list.push({ spot, stake: x, back });
      }
    }
    s.bets = next;
    if (list.some((l) => !l.to)) closeRound(s, net, g.min);
    else s.net = 0;
    return list;
  });
  const made = g.point !== null && t === g.point;
  const out = g.point !== null && t === 7;
  if (g.point === null) g.point = (POINTS as number[]).includes(t) ? (t as Point) : null;
  else if (made || out) g.point = null;
  if (out) {
    g.rolls = 0;
    do g.shooter = (g.shooter + 1) % g.seats.length;
    while (g.seats[g.shooter]!.out && g.shooter !== 0);
  }
  g.phase = 'done';
  return { total: t, settled, made, out };
}

/** Chances that the next roll wins or loses money overall. */
export function nextRoll(bets: Record<string, number>, point: Point | null, r: CrapsRules): { win: number; lose: number } {
  let win = 0;
  let lose = 0;
  for (let a = 1; a < 7; a++) for (let b = 1; b < 7; b++) {
    let net = 0;
    for (const [s, x] of Object.entries(bets)) {
      const v = judge(s, x, a, b, point, r);
      if (v && 'back' in v) net += v.back - x;
    }
    if (net > 1e-9) win++;
    else if (net < -1e-9) lose++;
  }
  return { win: win / 36, lose: lose / 36 };
}
