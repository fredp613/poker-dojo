import type { DeckStyle } from '../table/atlas';

export interface Settings {
  view: '2d' | '3d';
  deck: DeckStyle;
  back: number;
  pace: 'relaxed' | 'normal' | 'quick' | 'instant';
  sound: boolean;
  autoDeal: boolean;
  /** Live help */
  showWin: boolean;
  showPrice: boolean;
  showOuts: boolean;
  showFinish: boolean;
  /** Work out odds against hands that fit the betting, instead of random hands. */
  readRanges: boolean;
  hints: boolean;
  coachTalk: boolean;
  revealFolded: boolean;
}

export const DEFAULTS: Settings = {
  view: '2d', deck: 'big', back: 0, pace: 'normal', sound: true, autoDeal: false,
  showWin: true, showPrice: true, showOuts: true, showFinish: true, readRanges: true, hints: true, coachTalk: true, revealFolded: false,
};

export const PACE: Record<Settings['pace'], number> = { relaxed: 1.5, normal: 1, quick: 0.5, instant: 0 };

export const withDefaults = (s: Record<string, unknown> | null | undefined): Settings => ({ ...DEFAULTS, ...(s ?? {}) }) as Settings;

/** How much standing help is switched on, as a share. Feeds the rating so assisted wins count for less. */
export function standingHelp(s: Settings): number {
  return s.showWin ? 0.25 : s.showPrice || s.showOuts ? 0.12 : 0;
}
