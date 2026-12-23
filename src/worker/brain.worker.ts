import { analyse, odds } from '../core/ai/analysis';
import { decide } from '../core/ai/bot';
import type { GameState } from '../core/engine';
import type { Tone } from '../core/mind';
import { Rng } from '../core/rng';

/** Thinking happens off the main thread so animation never stutters. Input is always a viewFor() view. */
export type BrainRequest =
  | { id: number; op: 'decide'; view: GameState; tone?: Tone }
  | { id: number; op: 'analyse'; view: GameState; me: number; effort: number }
  | { id: number; op: 'odds'; view: GameState; me: number; read: boolean };

const rng = Rng.random();

self.onmessage = (m: MessageEvent<BrainRequest>) => {
  const q = m.data;
  try {
    const out = q.op === 'decide' ? decide(q.view, rng, q.tone) : q.op === 'analyse' ? analyse(q.view, q.me, rng, q.effort) : odds(q.view, q.me, rng, q.read);
    self.postMessage({ id: q.id, out });
  } catch (e) {
    self.postMessage({ id: q.id, error: String(e) });
  }
};
