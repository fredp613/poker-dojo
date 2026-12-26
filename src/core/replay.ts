import { act, type Action, type Card, dealBoard, type GameEvent, type GameState, setHole, settle, type Showdown, startHand } from './engine';

/** One thing that happened: a move, or at a real table, cards that were dealt or shown. */
export type Step = Action | { type: 'board'; cards: Card[] } | ({ type: 'settle' } & Showdown);

/**
 * A hand is stored as the table just before the deal plus everything that happened. The engine is
 * deterministic, so playing it again rebuilds every position exactly, in a couple of kilobytes.
 */
export interface Replay {
  start: GameState;
  acts: Step[];
  /** At a real table, the cards you said you hold. */
  hole?: Card[];
}

export function beginReplay(g: GameState): Replay {
  return structuredClone({ start: { ...g, deck: [], muck: [], board: [], log: [], results: [], seats: g.seats.map((s) => ({ ...s, hole: [], up: [] })) }, acts: [] });
}

export function step(g: GameState, s: Step): GameEvent[] {
  if (s.type === 'board') return dealBoard(g, s.cards);
  if (s.type === 'settle') return settle(g, s);
  return act(g, s);
}

/** The position after `n` steps, and the events that led from the previous one to it. */
export function replayTo(r: Replay, n: number): { g: GameState; events: GameEvent[] } {
  const g = structuredClone(r.start);
  let events = startHand(g);
  if (r.hole) setHole(g, g.hero, r.hole);
  for (let i = 0; i < Math.min(n, r.acts.length); i++) events = step(g, structuredClone(r.acts[i]!));
  return { g, events };
}

/** Take back the last step. Things changed since the deal that are not part of the hand are kept. */
export function undoStep(r: Replay, now: GameState): GameState {
  r.acts.pop();
  const { g } = replayTo(r, r.acts.length);
  if (now.nextStakes) g.nextStakes = now.nextStakes;
  if (now.nextButton !== undefined) g.nextButton = now.nextButton;
  g.seats.forEach((s, i) => (s.name = now.seats[i]!.name));
  return g;
}

/** Everyone before `seat` passes: checks when that is free, folds when it is not. Null if they cannot act this round. */
export function passTo(g: GameState, seat: number): Action[] | null {
  const t = structuredClone(g);
  const street = t.street;
  const out: Action[] = [];
  for (let i = 0; i < g.seats.length; i++) {
    if (t.phase !== 'bet' || t.street !== street) return null;
    if (t.toAct === seat) return out;
    if (t.toAct === t.hero) return null;
    const a: Action = { type: t.seats[t.toAct]!.bet >= t.currentBet ? 'check' : 'fold' };
    out.push(a);
    act(t, a);
  }
  return null;
}
