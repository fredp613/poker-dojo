/** One way to talk to all four games. */
import { type Card } from '../cards';
import type { Outcome } from '../mind';
import type { Rng } from '../rng';
import * as bac from './baccarat';
import * as bj from './blackjack';
import * as craps from './craps';
import { levelOf, LEVELS } from './levels';
import * as rl from './roulette';
import { cents, type HouseId, type SeatIn, takeBack } from './types';

export type HouseState = bj.BjState | rl.RouletteState | craps.CrapsState | bac.BacState;

export function newHouse(game: HouseId, level: number, bank: number, players: SeatIn[], rng: Rng): HouseState {
  const n = levelOf(game, level).level;
  const at = { level: n, bank, players, rng };
  switch (game) {
    case 'blackjack': { const l = LEVELS.blackjack[n - 1]!; return bj.newBlackjack({ ...at, min: l.min, max: l.max, rules: l.rules }); }
    case 'roulette': { const l = LEVELS.roulette[n - 1]!; return rl.newRoulette({ ...at, min: l.min, max: l.max, wheel: l.rules.wheel }); }
    case 'craps': { const l = LEVELS.craps[n - 1]!; return craps.newCraps({ ...at, min: l.min, max: l.max, rules: l.rules }); }
    default: { const l = LEVELS.baccarat[n - 1]!; return bac.newBaccarat({ ...at, min: l.min, max: l.max, rules: l.rules }); }
  }
}

export function bet(g: HouseState, id: number, spot: string, amount: number): boolean {
  switch (g.game) {
    case 'blackjack': return bj.betBlackjack(g, id, spot, amount);
    case 'roulette': return rl.betRoulette(g, id, spot, amount);
    case 'craps': return craps.betCraps(g, id, spot, amount);
    default: return bac.betBaccarat(g, id, spot, amount);
  }
}
/** Why a bet was refused, in words for the player. */
export function whyNot(g: HouseState, id: number, spot: string, amount: number): string {
  if (amount > g.seats[id]!.bank) return 'You do not have enough for that.';
  if (g.game === 'craps') return craps.problem(g, id, spot, amount) ?? 'That bet is not open now.';
  if (g.game === 'roulette') return 'That is over the limit for this bet.';
  return 'That is over the table limit.';
}
export function lift(g: HouseState, id: number, spot: string): boolean {
  if (g.phase !== 'bet' || (g.game === 'craps' && craps.locked(g, spot))) return false;
  takeBack(g.seats[id]!, spot);
  // Odds cannot stand without the bet they are behind.
  if (g.game === 'craps' && spot === 'dpass' && g.seats[id]!.bets.lay) takeBack(g.seats[id]!, 'lay');
  return true;
}
export const nameOf = (g: HouseState, spot: string) => (g.game === 'roulette' ? rl.spotName(spot) : g.game === 'craps' ? craps.spotName(spot) : g.game === 'baccarat' ? bac.SPOT_NAME[spot as bac.BacSpot] : 'Your bet');

/** House edge of a spot at this table, as a share of the stake. */
export function edgeOf(g: HouseState, spot: string): number {
  switch (g.game) {
    case 'roulette': return rl.edge(spot, g.wheel);
    case 'craps': return craps.edge(spot, g.rules);
    case 'baccarat': return bac.edge(spot as bac.BacSpot, g.rules);
    default: return bj.houseEdge(g.rules);
  }
}
/** The cheapest ordinary bet on this table. */
export function bestSpot(g: HouseState): string {
  switch (g.game) {
    case 'roulette': return 'red';
    case 'craps': return g.point ? (g.seats[0]!.bets.pass ? 'odds' : 'dcome') : 'dpass';
    case 'baccarat': return edgeOf(g, 'banker') <= edgeOf(g, 'player') ? 'banker' : 'player';
    default: return 'main';
  }
}

/** How a seat's round went, in the words the mood engine understands. */
export function outcomeOf(g: HouseState, id: number): Outcome {
  const s = g.seats[id]!;
  const swing = Math.tanh((5 * s.net) / Math.max(1, s.bought));
  let badBeat = false;
  if (g.game === 'blackjack' && s.net < 0) badBeat = g.hands[id]!.some((h) => !h.gave && bj.count(h.cards).total === 20) && bj.count(g.dealer).total === 21;
  if (g.game === 'baccarat' && s.net < 0 && g.winner !== 'tie') {
    const mine = s.last.player ? g.player : s.last.banker ? g.banker : [];
    badBeat = mine.length > 0 && bac.total(mine) >= 7;
  }
  return { swing, played: Object.keys(s.last).length > 0, won: s.net > 0, badBeat, pushedOut: false, potBb: Math.max(0, s.net / g.min) };
}

/** Bets that carry over or repeat, scaled to what the player can afford. */
export function repeat(g: HouseState, id: number): boolean {
  const s = g.seats[id]!;
  let any = false;
  for (const [spot, x] of Object.entries(s.last)) if (!s.bets[spot] && !/^d?come\d/.test(spot) && bet(g, id, spot, cents(Math.min(x, s.bank)))) any = true;
  return any;
}
export const open = (g: HouseState) => {
  g.phase = 'bet';
};
export type { Card };
