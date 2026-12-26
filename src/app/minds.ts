import { type Character, grow, type Mind, newCharacter, newMind, personaById } from '../core/mind';
import { Rng } from '../core/rng';
import type { App } from './app';
import { opponentById } from './opponents';
import type { SavedGame } from './session';

/** Shared by everything random about feelings and table talk. Never used for dealing. */
export const whim = Rng.random();

/** The stored character for a seat's portrait id, or a new one. Your own personality follows the setting. */
export function characterOf(app: App, id: string): Character {
  const traits = id === 'you' ? personaById(app.settings.persona).traits : (opponentById(id)?.traits ?? { o: 0, c: 0, e: 0, a: 0, n: 0 });
  let c = app.characters.get(id);
  if (!c) app.characters.set(id, (c = newCharacter(id, traits)));
  c.traits = traits;
  return c;
}

/** Everyone's feelings for this game, by seat. Games saved before moods existed get them now. */
export function mindsOf(app: App, s: SavedGame): Mind[] {
  if (!s.minds || s.minds.length !== s.g.seats.length) s.minds = s.g.seats.map((x) => newMind(characterOf(app, x.avatar), whim));
  return s.minds;
}

export const keepCharacters = (app: App, ids: string[]) => app.api.saveCharacters(ids.map((id) => characterOf(app, id)));

/** At the end of a game everybody who played has learned something. Returns your experience gained. */
export function growAll(app: App, s: SavedGame, accuracy: number): number {
  const g = s.g;
  const before = characterOf(app, 'you').xp;
  const alive = g.seats.filter((x) => !x.out).length;
  for (const x of g.seats) {
    if (g.manual && x.id !== g.hero) continue; // their portrait is only borrowed
    const place = x.place || (x.id === g.hero ? alive : 1);
    const result = g.mode === 'tournament' ? 1 - (place - 1) / (g.seats.length - 1) : x.stack > x.bought ? 1 : 0;
    const won = g.mode === 'tournament' ? place === 1 : x.stack > x.bought;
    app.characters.set(x.avatar, grow(characterOf(app, x.avatar), { hands: s.meta.hands, result: Math.max(0, Math.min(1, result)), won, accuracy: x.id === g.hero ? accuracy : undefined }));
  }
  void keepCharacters(app, g.manual ? ['you'] : g.seats.map((x) => x.avatar)).catch(() => {});
  return Math.round(characterOf(app, 'you').xp - before);
}
