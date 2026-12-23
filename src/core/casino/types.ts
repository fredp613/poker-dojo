import type { RngState } from '../rng';

export const HOUSE_GAMES = ['blackjack', 'roulette', 'craps', 'baccarat'] as const;
export type HouseId = (typeof HOUSE_GAMES)[number];
export const isHouse = (x: string): x is HouseId => (HOUSE_GAMES as readonly string[]).includes(x);

export interface HouseSeat {
  id: number;
  name: string;
  avatar: string;
  bank: number;
  /** Bankroll brought to the table, plus anything added later. */
  bought: number;
  /** Money on the table, by spot. */
  bets: Record<string, number>;
  /** Last round's bets, for repeating them. */
  last: Record<string, number>;
  /** Money won or lost in the round just finished. */
  net: number;
  /** Rounds lost in a row; betting systems use it. */
  cold: number;
  out: boolean;
}

export interface HouseBase {
  v: 1;
  game: HouseId;
  level: number;
  rng: RngState;
  round: number;
  min: number;
  max: number;
  hero: 0;
  seats: HouseSeat[];
}

export interface SeatIn {
  name: string;
  avatar: string;
}
export const seat = (id: number, p: SeatIn, bank: number): HouseSeat => ({ id, name: p.name, avatar: p.avatar, bank, bought: bank, bets: {}, last: {}, net: 0, cold: 0, out: false });

export const cents = (x: number) => Math.round(x * 100) / 100;
export const staked = (s: HouseSeat) => cents(Object.values(s.bets).reduce((a, b) => a + b, 0));

/** Take money from a bankroll and put it on a spot. Returns false when the player cannot cover it. */
export function put(s: HouseSeat, spot: string, amount: number): boolean {
  if (!(amount > 0) || amount > s.bank + 1e-9) return false;
  s.bank = cents(s.bank - amount);
  s.bets[spot] = cents((s.bets[spot] ?? 0) + amount);
  return true;
}
export function takeBack(s: HouseSeat, spot: string) {
  s.bank = cents(s.bank + (s.bets[spot] ?? 0));
  delete s.bets[spot];
}
/** A finished round: remember it, and sit out anyone who cannot cover another bet. */
export function closeRound(s: HouseSeat, net: number, min: number) {
  s.net = cents(net);
  if (net < 0) s.cold++;
  else if (net > 0) s.cold = 0;
  s.out = s.bank < min && !Object.keys(s.bets).length;
}
