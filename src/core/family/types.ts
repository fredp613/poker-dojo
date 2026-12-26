import type { RngState } from '../rng';

export const FAMILY_GAMES = ['five', 'eights', 'last', 'war', 'patience'] as const;
export type FamilyId = (typeof FAMILY_GAMES)[number];
export const isFamily = (x: string): x is FamilyId => (FAMILY_GAMES as readonly string[]).includes(x);

export interface FamilyBase {
  v: 1;
  game: FamilyId;
  rng: RngState;
  /** Played with real cards: unknown cards are -1 and nothing is dealt here. */
  manual: boolean;
}
export interface Player {
  name: string;
  avatar: string;
}

/** The two jokers of a 500 deck. The black one is higher. */
export const RED_JOKER = 52;
export const BLACK_JOKER = 53;

export interface Advice<M> {
  move: M;
  /** What to do, in a few words. */
  label: string;
  why: string;
}

export const count = (xs: number[], f: (x: number) => boolean) => xs.reduce((a, x) => a + (f(x) ? 1 : 0), 0);
export const without = <T>(xs: T[], x: T): T[] => {
  const i = xs.indexOf(x);
  return i < 0 ? xs : [...xs.slice(0, i), ...xs.slice(i + 1)];
};
