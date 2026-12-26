import type { Lang } from '../i18n';
import type { DeckStyle } from '../table/atlas';
import type { CardSize, DesignId, ViewId } from '../table/looks';
import type { ThemeId } from '../ui/themes';

export interface Settings {
  language: Lang;
  view: ViewId;
  design: DesignId;
  deck: DeckStyle;
  back: number;
  theme: ThemeId;
  /** Colours and marks that do not rely on telling red from green. */
  colourSafe: boolean;
  cardSize: CardSize;
  /** Your cards stay face down until you lift them. */
  peek: boolean;
  /** The betting panel: everything, or just what you need. */
  panel: 'full' | 'slim';
  /** Players have feelings that change how they act and play. */
  moods: boolean;
  trash: boolean;
  /** Dealers ask what a croupier should know. */
  questions: boolean;
  persona: string;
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
  /** Show the coach's pick beside the bet sizes on every turn. */
  suggest: boolean;
  coachTalk: boolean;
  revealFolded: boolean;
  revision: number;
}

export const DEFAULTS: Settings = {
  language: 'en',   view: 'high', design: 'dojo', deck: 'big', back: 0, theme: 'casino', colourSafe: false, cardSize: 'm', peek: false, panel: 'full', moods: true, trash: true, questions: true, persona: 'steady', pace: 'normal', sound: true, autoDeal: false,
  showWin: true, showPrice: true, showOuts: true, showFinish: true, readRanges: true, hints: true, suggest: true, coachTalk: true, revealFolded: false, revision: 3,
};

export const PACE: Record<Settings['pace'], number> = { relaxed: 1.5, normal: 1, quick: 0.5, instant: 0 };

/** Raised when a default changes and existing players should get it too. 3: five camera views. */
const REVISION = 3;

export function withDefaults(s: Record<string, unknown> | null | undefined): Settings {
  const out = { ...DEFAULTS, ...(s ?? {}) } as Settings;
  if (((s?.revision as number) ?? 1) < 3) out.view = 'high';
  out.revision = REVISION;
  return out;
}

/** How much standing help is switched on, as a share. Feeds the rating so assisted wins count for less. */
export function standingHelp(s: Settings): number {
  return (s.showWin ? 0.25 : s.showPrice || s.showOuts ? 0.12 : 0) + (s.suggest ? 0.4 : 0);
}
