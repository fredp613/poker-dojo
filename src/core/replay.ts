import { act, type Action, type GameEvent, type GameState, startHand } from './engine';

/**
 * A hand is stored as the table just before the deal plus the actions taken. The engine is
 * deterministic, so playing them again rebuilds every position exactly, in a couple of kilobytes.
 */
export interface Replay {
  start: GameState;
  acts: Action[];
}

export function beginReplay(g: GameState): Replay {
  return structuredClone({ start: { ...g, deck: [], muck: [], board: [], log: [], results: [], seats: g.seats.map((s) => ({ ...s, hole: [], up: [] })) }, acts: [] });
}

/** The position after `n` actions, and the events that led from the previous one to it. */
export function replayTo(r: Replay, n: number): { g: GameState; events: GameEvent[] } {
  const g = structuredClone(r.start);
  let events = startHand(g);
  for (let i = 0; i < Math.min(n, r.acts.length); i++) events = act(g, structuredClone(r.acts[i]!));
  return { g, events };
}
