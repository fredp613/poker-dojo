import { keepNamesIn } from '../i18n';
import { type FiveState, newFive } from '../core/family/five';
import { newPatience, type PatienceState } from '../core/family/patience';
import { newShed, type ShedState } from '../core/family/shed';
import { FAMILY_GAMES, type FamilyId, isFamily } from '../core/family/types';
import { newWar, type WarState } from '../core/family/war';
import { rateTournament, type RatingChange } from '../core/rating';
import type { Look } from '../ui/stage';
import type { App } from './app';
import { houseRow } from './house';
import { OPPONENTS } from './opponents';

export type FamilyState = FiveState | ShedState | WarState | PatienceState;
export interface FamilySetup {
  /** At a real table, with real cards. */
  manual: boolean;
  players: number;
  level: number;
  target: number;
  /** 500: the Quebec deck. Crazy Eights: action cards. Solitaire: turn three. */
  extra: boolean;
  names: string[];
}
export interface FamilySave {
  v: 1;
  g: FamilyState;
  level: number;
  setup: FamilySetup;
  /** Earlier positions, for taking moves back. */
  past: string[];
  hints: number;
  turns: number;
  startedAt: number;
  look?: Look;
  /** The result is on record. */
  done?: { won: boolean; change: RatingChange | null };
}
export interface FamilyRecord {
  played: number;
  won: number;
  /** Fewest moves in a won Solitaire. */
  best: number | null;
}
interface Kept {
  v: 1;
  save: FamilySave | null;
  record: FamilyRecord;
}

export const FAMILY_INFO: Record<FamilyId, { name: string; blurb: string; players: number[]; rated: boolean; targets: [number, string][]; extra: [string, string] | null; rules: string[] }> = {
  five: {
    name: '500', blurb: 'Bid, choose trumps and take tricks with a partner.', players: [4], rated: true, targets: [[500, '500 points'], [250, '250 points']],
    extra: ['Quebec deck', 'Two jokers and six cards in the kitty, instead of one joker and three.'],
    rules: [
      'Two teams of two. You and the player across from you are partners.',
      'Everyone gets ten cards. Bid how many tricks your team will take, from six to ten, and in which suit. Suits go up from spades, clubs, diamonds and hearts to no trumps.',
      'The highest bidder picks up the kitty, puts the same number of cards aside, and leads.',
      'Follow suit if you can. The joker is the highest card, then the jack of trumps, then the other jack of the same colour, then ace down.',
      'With no trumps, a joker wins any trick, but only play it when you cannot follow. If you lead it, you name the suit.',
      'Make your bid and you score its value. Miss it and you lose that much. The other team gets ten points a trick.',
      'Misère means losing every trick, alone, for 250. Open misère is the same with your cards on the table, for 500.',
      'A team wins by reaching the target with a bid it made, and loses by falling as far below zero.',
    ],
  },
  eights: {
    name: 'Crazy Eights', blurb: 'Match the suit or the number. Eights go on anything.', players: [2, 3, 4, 5, 6], rated: true, targets: [[0, 'One round'], [100, '100 points'], [200, '200 points']],
    extra: ['Action cards', 'A two makes the next player draw two, a queen skips them and an ace turns the game round.'],
    rules: [
      'Everyone gets five cards, or seven with two players.',
      'Play a card with the same suit or number as the one on the pile. An eight goes on anything, and you name the next suit.',
      'If you cannot play, draw until you can.',
      'The first player with no cards wins the round and scores what the others hold: 50 for an eight, 10 for a face card, 1 for an ace, and the number on the rest.',
    ],
  },
  last: {
    name: 'Last Card', blurb: 'Four colours, skips, turnarounds and wild cards. Same rules as Uno.', players: [2, 3, 4, 5, 6], rated: true, targets: [[0, 'One round'], [200, '200 points'], [500, '500 points']],
    extra: null,
    rules: [
      'Everyone gets seven cards from a deck of 108.',
      'Play a card with the same colour, number or sign as the one on the pile.',
      'A crossed circle skips the next player, turning arrows change direction, and +2 makes the next player draw two and miss a turn.',
      'A wild card goes on anything, and you name the colour. A wild +4 also makes the next player draw four, but only play it when you have nothing in the right colour.',
      'If you cannot play, draw one card. You may play it straight away.',
      'The first player with no cards scores what the others hold: 50 for a wild card, 20 for an action card, and the number on the rest.',
    ],
  },
  war: {
    name: 'War', blurb: 'Highest card takes it all. No thinking needed, great with little ones.', players: [2, 3, 4], rated: false, targets: [[26, 'Quick, 26 battles'], [0, 'Until someone has every card']], extra: null,
    rules: [
      'The deck is shared out. Everyone turns over a card, and the highest takes them all. Aces are high.',
      'On a tie there is a war: three cards face down and one face up. The highest takes the lot.',
      'Whoever has the most cards at the end wins.',
    ],
  },
  patience: {
    name: 'Solitaire', blurb: 'The classic, Klondike. Build four suits from ace to king.', players: [1], rated: false, targets: [], extra: ['Turn three cards', 'Harder: only every third card of the stock can be used.'],
    rules: [
      'Build the four piles at the top from ace to king, one suit each.',
      'In the columns, go down in number and switch between red and black. Move part of a column together.',
      'Only a king can start an empty column.',
      'Tap the stock to turn over new cards. You can go through it as often as you like.',
    ],
  },
};
export const FAMILY_LEVELS = [
  { level: 1, name: 'Easy', blurb: 'Plays what fits. Good for children.', rating: 850 },
  { level: 2, name: 'Medium', blurb: 'Thinks before playing.', rating: 1100 },
  { level: 3, name: 'Hard', blurb: 'Counts cards and watches you.', rating: 1400 },
];
export const DEFAULT_FAMILY: Record<FamilyId, FamilySetup> = {
  five: { manual: false, players: 4, level: 2, target: 500, extra: false, names: ['', '', ''] },
  eights: { manual: false, players: 4, level: 2, target: 0, extra: false, names: ['', '', '', '', ''] },
  last: { manual: false, players: 4, level: 2, target: 0, extra: false, names: ['', '', '', '', ''] },
  war: { manual: false, players: 2, level: 1, target: 26, extra: false, names: ['', '', ''] },
  patience: { manual: false, players: 1, level: 1, target: 0, extra: false, names: [] },
};

export const familyRow = (app: App, game: FamilyId) => houseRow(app, game);
export function kept(app: App, game: FamilyId): Kept {
  const k = familyRow(app, game).save as Partial<Kept> | null;
  const ok = k?.v === 1 && k.save?.v === 1 && k.save.g?.game === game;
  return { v: 1, save: ok ? k.save! : null, record: { played: 0, won: 0, best: null, ...(k?.v === 1 ? k.record : {}) } };
}
export function keepFamily(app: App, game: FamilyId, k: Kept) {
  const row = familyRow(app, game);
  row.save = k;
  keepNamesIn(k);
  return app.api.saveHouse(row);
}
export const savedFamily = (app: App): FamilySave[] => FAMILY_GAMES.flatMap((g) => {
  const s = kept(app, g).save;
  return s && !s.done ? [s] : [];
});
export const familyGame = (x: string): FamilyId | null => (isFamily(x) ? x : null);

/** Everything but the first deal, which at a real table needs your cards. */
export function newFamily(game: FamilyId, s: FamilySetup, me: string, up?: number[], starter = 0): FamilySave {
  const cast = [...OPPONENTS];
  for (let i = cast.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cast[i], cast[j]] = [cast[j]!, cast[i]!];
  }
  const players = [{ name: me, avatar: 'you' }, ...cast.slice(0, s.players - 1).map((o, i) => ({ name: s.manual ? s.names[i]?.trim() || `Player ${i + 2}` : o.name, avatar: o.id }))];
  const g: FamilyState = game === 'five' ? newFive({ players, quebec: s.extra, target: s.target, manual: s.manual, ...(s.manual ? { dealer: starter } : {}) })
    : game === 'war' ? newWar({ players, limit: s.target, manual: s.manual })
      : game === 'patience' ? newPatience({ draw: s.extra ? 3 : 1, manual: s.manual, up })
        : newShed({ game, players, target: s.target, actions: s.extra, manual: s.manual, ...(s.manual ? { starter } : {}) });
  return { v: 1, g, level: s.level, setup: structuredClone(s), past: [], hints: 0, turns: 0, startedAt: Date.now() };
}

/** Put a finished game on record. Games against the app in games of skill also move your rating. */
export function closeFamily(app: App, s: FamilySave, won: boolean, places: { mine: number; others: number[] } | null) {
  if (s.done) return s.done;
  const game = s.g.game;
  const row = familyRow(app, game);
  const { record } = kept(app, game);
  record.played++;
  if (won) record.won++;
  if (won && s.g.game === 'patience') record.best = Math.min(record.best ?? Infinity, s.g.moves);
  let change: RatingChange | null = null;
  if (FAMILY_INFO[game].rated && !s.g.manual && places) {
    const foe = FAMILY_LEVELS[s.level - 1]!.rating;
    change = rateTournament(row.rating, row.games, places.mine, places.others.map((place) => ({ rating: foe, place })), s.turns ? Math.min(1, s.hints / s.turns) : 0);
    row.rating = change.after;
    row.peak = Math.max(row.peak, change.after);
  }
  row.games++;
  s.done = { won, change };
  s.past = [];
  void keepFamily(app, game, { v: 1, save: s, record }).catch(() => {});
  return s.done;
}
