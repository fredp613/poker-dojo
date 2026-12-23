import type { Analysis, Odds } from '../core/ai/analysis';
import type { Action, GameState } from '../core/engine';
import type { Tone } from '../core/mind';
import type { BrainRequest } from '../worker/brain.worker';

type Ask = BrainRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;

class Pool {
  private w = new Worker(new URL('../worker/brain.worker.ts', import.meta.url), { type: 'module' });
  private n = 0;
  private open = new Map<number, { ok: (v: never) => void; no: (e: Error) => void }>();
  constructor() {
    this.w.onmessage = (m: MessageEvent<{ id: number; out?: never; error?: string }>) => {
      const p = this.open.get(m.data.id);
      this.open.delete(m.data.id);
      if (m.data.error) p?.no(new Error(m.data.error));
      else p?.ok(m.data.out as never);
    };
  }
  ask<T>(q: Ask): Promise<T> {
    const id = ++this.n;
    return new Promise((ok, no) => {
      this.open.set(id, { ok: ok as never, no });
      this.w.postMessage({ ...q, id });
    });
  }
}

/** Opponents and coaching get separate workers, so a deep analysis never delays the game. */
export class Brain {
  private table = new Pool();
  private study = new Pool();
  decide = (view: GameState, tone?: Tone) => this.table.ask<Action>({ op: 'decide', view, tone });
  odds = (view: GameState, me: number, read: boolean) => this.study.ask<Odds>({ op: 'odds', view, me, read });
  analyse = (view: GameState, me: number, effort: number) => this.study.ask<Analysis>({ op: 'analyse', view, me, effort });
}
