import { Rng } from '../rng';
import { cents, closeRound, type HouseBase, put, type SeatIn, seat } from './types';

export type Wheel = 'french' | 'european' | 'american' | 'triple';
/** 37 stands for 00 and 38 for 000. */
export const pocketName = (n: number) => (n === 37 ? '00' : n === 38 ? '000' : String(n));

const EURO = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const WHEELS: Record<Wheel, number[]> = {
  french: EURO, european: EURO,
  american: [0, 28, 9, 26, 30, 11, 7, 20, 32, 17, 5, 22, 34, 15, 3, 24, 36, 13, 1, 37, 27, 10, 25, 29, 12, 8, 19, 31, 18, 6, 21, 33, 16, 4, 23, 35, 14, 2],
  triple: [0, 38, 37, ...EURO.slice(1)],
};
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colourOf = (n: number): 'red' | 'black' | 'green' => (n === 0 || n > 36 ? 'green' : RED.has(n) ? 'red' : 'black');

const range = (a: number, b: number, f: (n: number) => boolean = () => true) => Array.from({ length: b - a + 1 }, (_, i) => a + i).filter(f);
const OUTSIDE: Record<string, { name: string; cover: number[] }> = {
  red: { name: 'Red', cover: range(1, 36, (n) => RED.has(n)) }, black: { name: 'Black', cover: range(1, 36, (n) => !RED.has(n)) },
  odd: { name: 'Odd', cover: range(1, 36, (n) => n % 2 === 1) }, even: { name: 'Even', cover: range(1, 36, (n) => n % 2 === 0) },
  low: { name: '1 to 18', cover: range(1, 18) }, high: { name: '19 to 36', cover: range(19, 36) },
  d1: { name: 'First dozen', cover: range(1, 12) }, d2: { name: 'Second dozen', cover: range(13, 24) }, d3: { name: 'Third dozen', cover: range(25, 36) },
  c1: { name: 'First column', cover: range(1, 36, (n) => n % 3 === 1) }, c2: { name: 'Second column', cover: range(1, 36, (n) => n % 3 === 2) }, c3: { name: 'Third column', cover: range(1, 36, (n) => n % 3 === 0) },
};
export const EVENS = ['red', 'black', 'odd', 'even', 'low', 'high'];
export const inside = (...n: number[]) => `n${[...n].sort((a, b) => a - b).join('-')}`;

/** Numbers a spot covers. Spots are named: red, d1, c3, or n17-20 for a split. */
export function cover(spot: string): number[] {
  return OUTSIDE[spot]?.cover ?? spot.slice(1).split('-').map(Number);
}
const KIND: Record<number, string> = { 1: 'Straight up', 2: 'Split', 3: 'Street', 4: 'Corner', 5: 'Five-number basket', 6: 'Six line' };
export function spotName(spot: string): string {
  if (OUTSIDE[spot]) return OUTSIDE[spot]!.name;
  const c = cover(spot);
  return c.length === 1 ? `Number ${pocketName(c[0]!)}` : `${KIND[c.length]} ${c.map(pocketName).join(', ')}`;
}
/** To 1. The basket is the one bet that pays short of the pattern. */
export const pays = (spot: string) => {
  const n = cover(spot).length;
  return n === 5 ? 6 : 36 / n - 1;
};
export const pockets = (w: Wheel) => WHEELS[w].length;
/** Average loss per unit staked. */
export function edge(spot: string, w: Wheel): number {
  const n = cover(spot).length;
  const N = pockets(w);
  const half = w === 'french' && EVENS.includes(spot) ? 0.5 / N : 0; // half back on zero
  return -((n * (pays(spot) + 1)) / N + half - 1);
}

/** Is this a bet the layout offers? */
export function legalSpot(spot: string, w: Wheel): boolean {
  if (OUTSIDE[spot]) return true;
  if (!/^n\d+(-\d+)*$/.test(spot)) return false;
  const c = cover(spot);
  const top = w === 'triple' ? 38 : w === 'american' ? 37 : 36;
  if (new Set(c).size !== c.length || c.some((n) => n > top) || spot !== inside(...c)) return false;
  if (c.length === 1) return true;
  const zero = c.filter((n) => n === 0 || n > 36);
  if (zero.length) {
    const s = c.join();
    const ok = ['0,1', '0,2', '0,3', '0,1,2', '0,2,3', ...(top === 36 ? ['0,1,2,3'] : ['0,37', '2,37', '3,37', '0,1,2,3,37'.split(',').sort((a, b) => +a - +b).join()])];
    return ok.includes(s);
  }
  const col = (n: number) => (n - 1) % 3;
  const [a, b] = c as [number, number];
  if (c.length === 2) return b - a === 3 || (b - a === 1 && col(a) < 2);
  if (c.length === 3) return col(a) === 0 && c[2] === a + 2;
  if (c.length === 4) return col(a) < 2 && b === a + 1 && c[2] === a + 3 && c[3] === a + 4;
  if (c.length === 6) return col(a) === 0 && c.every((n, i) => n === a + i);
  return false;
}

/** Announced bets on the racetrack, in chips per spot. */
export const CALLS: Record<string, { name: string; chips: [string, number][] }> = {
  voisins: { name: 'Neighbours of zero', chips: [['n0-2-3', 2], ['n4-7', 1], ['n12-15', 1], ['n18-21', 1], ['n19-22', 1], ['n32-35', 1], ['n25-26-28-29', 2]] },
  tiers: { name: 'Thirds of the wheel', chips: [['n5-8', 1], ['n10-11', 1], ['n13-16', 1], ['n23-24', 1], ['n27-30', 1], ['n33-36', 1]] },
  orphelins: { name: 'Orphans', chips: [['n1', 1], ['n6-9', 1], ['n14-17', 1], ['n17-20', 1], ['n31-34', 1]] },
};
/** A number and the two on each side of it on the wheel. */
export function neighbours(n: number, w: Wheel, reach = 2): number[] {
  const ring = WHEELS[w];
  const i = ring.indexOf(n);
  return Array.from({ length: reach * 2 + 1 }, (_, k) => ring[(i + k - reach + ring.length) % ring.length]!);
}

export interface RouletteState extends HouseBase {
  game: 'roulette';
  wheel: Wheel;
  phase: 'bet' | 'done';
  hit: number | null;
  /** Newest first. */
  history: number[];
}

export function newRoulette(o: { level: number; wheel: Wheel; min: number; max: number; bank: number; players: SeatIn[]; rng: Rng }): RouletteState {
  return { v: 1, game: 'roulette', level: o.level, wheel: o.wheel, rng: o.rng.s, round: 0, min: o.min, max: o.max, hero: 0, seats: o.players.map((p, i) => seat(i, p, o.bank)), phase: 'bet', hit: null, history: [] };
}

export function betRoulette(g: RouletteState, id: number, spot: string, amount: number): boolean {
  if (g.phase !== 'bet' || !legalSpot(spot, g.wheel)) return false;
  // The table limit is on what a bet can win, so inside bets have lower stakes.
  if (((g.seats[id]!.bets[spot] ?? 0) + amount) * Math.max(1, pays(spot) / 5) > g.max) return false;
  return put(g.seats[id]!, spot, amount);
}

/** Money returned for one spot, stake included. */
export function returns(spot: string, stake: number, n: number, w: Wheel): number {
  if (cover(spot).includes(n)) return stake * (pays(spot) + 1);
  return w === 'french' && n === 0 && EVENS.includes(spot) ? stake / 2 : 0;
}

export function spin(g: RouletteState): number {
  const ring = WHEELS[g.wheel];
  const n = ring[new Rng(g.rng).int(ring.length)]!;
  g.hit = n;
  g.history = [n, ...g.history].slice(0, 60);
  g.round++;
  g.phase = 'done';
  for (const s of g.seats) {
    let stake = 0;
    let back = 0;
    for (const [spot, x] of Object.entries(s.bets)) {
      stake += x;
      back += returns(spot, x, n, g.wheel);
    }
    s.last = s.bets;
    s.bets = {};
    s.bank = cents(s.bank + back);
    if (stake) closeRound(s, back - stake, g.min);
    else s.net = 0;
  }
  return n;
}
/** Chance that a set of bets shows a profit on the next spin. */
export function chanceAhead(bets: Record<string, number>, w: Wheel): number {
  const stake = Object.values(bets).reduce((a, b) => a + b, 0);
  if (!stake) return 0;
  const ring = WHEELS[w];
  return ring.filter((n) => Object.entries(bets).reduce((a, [s, x]) => a + returns(s, x, n, w), 0) > stake + 1e-9).length / ring.length;
}
