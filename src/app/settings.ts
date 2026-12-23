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
  revision: number;
}

export const DEFAULTS: Settings = {
  view: '3d', deck: 'big', back: 0, pace: 'normal', sound: true, autoDeal: false,
  showWin: true, showPrice: true, showOuts: true, showFinish: true, readRanges: true, hints: true, coachTalk: true, revealFolded: false, revision: 2,
};

export const PACE: Record<Settings['pace'], number> = { relaxed: 1.5, normal: 1, quick: 0.5, instant: 0 };

/** Raised when a default changes and existing players should get it too. 2: the 3D table. */
const REVISION = 2;

export function withDefaults(s: Record<string, unknown> | null | undefined): Settings {
  const out = { ...DEFAULTS, ...(s ?? {}) } as Settings;
  if (((s?.revision as number) ?? 1) < 2) out.view = '3d';
  out.revision = REVISION;
  return out;
}

/** How much standing help is switched on, as a share. Feeds the rating so assisted wins count for less. */
export function standingHelp(s: Settings): number {
  return s.showWin ? 0.25 : s.showPrice || s.showOuts ? 0.12 : 0;
}
