import type { FamilyId } from '../core/family/types';
import type { HouseMark } from '../core/casino/advice';
import { type HouseCoach, coachesFor } from '../core/casino/coaches';
import { levelOf } from '../core/casino/levels';
import { type HouseState, newHouse, open } from '../core/casino/play';
import { type HouseId, HOUSE_GAMES, isHouse, staked, takeBack } from '../core/casino/types';
import { grow, type Mind } from '../core/mind';
import { gameScore, rateHouse, START_RATING } from '../core/rating';
import { Rng } from '../core/rng';
import type { HouseGame, Session } from '../db/schema';
import type { Look } from '../ui/stage';
import type { App } from './app';
import { characterOf, keepCharacters } from './minds';
import { OPPONENTS } from './opponents';

export type HouseRow = Omit<HouseGame, 'userId' | 'updatedAt'>;
export interface HouseSetupChoice {
  level: number;
  others: number;
  /** Bankroll in table minimums. */
  depth: number;
}
export const HOUSE_SETUP: HouseSetupChoice = { level: 1, others: 3, depth: 100 };

export interface HouseSave {
  v: 1;
  g: HouseState;
  meta: { id: string; startedAt: number; level: number; hints: number; chances: number; asked: number };
  marks: HouseMark[];
  minds?: Mind[];
  spoken?: Record<number, number>;
  look?: Look;
  /** Bets you added since the last roll, for marking. */
  fresh?: Record<string, number>;
}

export function houseRow(app: App, game: HouseId | FamilyId): HouseRow {
  let r = app.houses.get(game);
  if (!r) app.houses.set(game, (r = { game, rating: START_RATING, games: 0, peak: START_RATING, coachId: null, save: null }));
  return r;
}
export const keepHouse = (app: App, game: HouseId) => app.api.saveHouse(houseRow(app, game));

export function readHouseSave(x: unknown): HouseSave | null {
  const s = x as HouseSave | null;
  if (!s || s.v !== 1 || s.g?.v !== 1 || !isHouse(s.g.game) || !Array.isArray(s.g.seats) || !s.g.seats[0] || !Array.isArray(s.marks)) return null;
  return s;
}
export const savedHouses = (app: App) => HOUSE_GAMES.map((g) => readHouseSave(houseRow(app, g).save)).filter((s) => s !== null);

export function createHouse(game: HouseId, c: HouseSetupChoice, me: string): HouseSave {
  const rng = Rng.random();
  const cast = rng.shuffle([...OPPONENTS]).slice(0, c.others);
  const l = levelOf(game, c.level);
  const g = newHouse(game, c.level, l.min * c.depth, [{ name: me, avatar: 'you' }, ...cast.map((o) => ({ name: o.name, avatar: o.id }))], Rng.random());
  return { v: 1, g, meta: { id: crypto.randomUUID(), startedAt: Date.now(), level: l.level, hints: 0, chances: 0, asked: 0 }, marks: [] };
}

/** Questions count for more than routine bets: in games of chance, they are the skill. */
const weight = (m: HouseMark) => (m.kind === 'question' ? 3 : m.kind === 'play' ? 2 : 1);
export function accuracyOf(marks: HouseMark[]): number {
  const w = marks.reduce((a, m) => a + weight(m), 0);
  return w ? marks.reduce((a, m) => a + weight(m) * m.accuracy, 0) / w : 0;
}

export interface HouseEnding {
  session: Omit<Session, 'userId'>;
  delta: number;
  net: number;
  gained: number;
  unlocked: HouseCoach[];
}

/** Cash out, rate the session and let everyone learn from it. */
export function closeHouse(app: App, s: HouseSave): HouseEnding {
  const g = s.g;
  // Bets still on the table come back.
  for (const x of g.seats) {
    if (g.phase === 'bet' || g.phase === 'done') for (const k of Object.keys(x.bets)) takeBack(x, k);
  }
  const row = houseRow(app, g.game);
  const me = g.seats[0]!;
  const accuracy = accuracyOf(s.marks);
  const net = Math.round((me.bank + staked(me) - me.bought) * 100) / 100;
  const units = net / g.min;
  const help = s.meta.chances ? Math.min(1, s.meta.hints / s.meta.chances) : 0;
  const r = rateHouse(row.rating, row.games, levelOf(g.game, g.level).rating, accuracy, s.marks.length, help);
  const peak = Math.max(row.peak, r.after);
  const unlocked = coachesFor(g.game).filter((c) => c.unlock > row.peak && c.unlock <= peak);
  Object.assign(row, { rating: r.after, games: row.games + 1, peak, save: null });
  void keepHouse(app, g.game).catch(() => {});
  const result = 0.5 + 0.5 * Math.tanh(units / (3 * Math.sqrt(Math.max(1, g.round))));
  let gained = 0;
  if (app.settings.moods) {
    const before = characterOf(app, 'you').xp;
    g.seats.forEach((x, i) => {
      const won = x.bank > x.bought;
      app.characters.set(x.avatar, grow(characterOf(app, x.avatar), { hands: Math.min(60, Math.round(g.round / 2)), result: won ? 1 : 0, won, accuracy: i ? undefined : accuracy }));
    });
    gained = Math.round(characterOf(app, 'you').xp - before);
    void keepCharacters(app, g.seats.map((x) => x.avatar)).catch(() => {});
  }
  return {
    delta: r.delta, net, gained, unlocked,
    session: {
      id: s.meta.id, variant: g.game, mode: 'house', level: g.level, players: g.seats.length, startedAt: s.meta.startedAt, endedAt: Date.now(), hands: g.round, place: null,
      netBb: Math.round(units * 10) / 10, accuracy: Math.round(accuracy * 10) / 10, score: s.marks.length ? gameScore(accuracy, result) : 0, ratingBefore: r.before, ratingAfter: r.after, assist: help,
    },
  };
}
export { open };
