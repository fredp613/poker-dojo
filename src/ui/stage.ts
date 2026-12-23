import type { DeckStyle } from '../table/atlas';
import type { Stage } from '../table/pose';

/** Each table is downloaded only when it is first shown. */
export const createStage = async (kind: '2d' | '3d', deck: DeckStyle): Promise<Stage> =>
  kind === '3d' ? (await import('../table/stage3d')).createStage3D(deck) : (await import('../table/stage2d')).createStage2D(deck);
