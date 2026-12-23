import { VARIANTS } from '../variants';
export { hiValue, loValue, type Variant } from '../variants';
export { variantOf } from '../engine';
import type { GameState } from '../engine';

/** Draws a given seat still has coming. */
export function drawsLeft(g: GameState, seat: number): number {
  const v = VARIANTS[g.variant];
  if (v.family !== 'draw') return 0;
  return v.draws - g.log.filter((e) => e.seat === seat && e.type === 'draw').length;
}
